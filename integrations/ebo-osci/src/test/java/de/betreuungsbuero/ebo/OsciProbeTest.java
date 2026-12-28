package de.betreuungsbuero.ebo;

import de.osci.osci12.OSCIException;
import de.osci.osci12.common.Constants;
import de.osci.osci12.messagetypes.OfflineManager;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.HashMap;
import java.util.HexFormat;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import org.bouncycastle.asn1.cms.CMSObjectIdentifiers;
import org.bouncycastle.asn1.cms.ContentInfo;
import de.osci.osci12.common.DialogHandler;
import de.osci.osci12.extinterfaces.TransportI;
import de.osci.osci12.messagetypes.StoreDelivery;
import de.osci.osci12.messagetypes.StoredMessage;
import de.osci.osci12.roles.Addressee;
import de.osci.osci12.roles.Intermed;
import de.osci.osci12.roles.Originator;
import de.osci.osci12.roles.Reader;
import de.osci.osci12.samples.impl.crypto.PKCS12Decrypter;
import de.osci.osci12.samples.impl.crypto.PKCS12Signer;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.io.TempDir;

import static de.betreuungsbuero.ebo.VhnContainerTest.NOT_A_SIGNATURE;
import static de.betreuungsbuero.ebo.LabVhn.testXml;
import static org.junit.jupiter.api.Assertions.*;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class OsciProbeTest {
    private Map<String, byte[]> original;
    private LabIdentity originator;
    private LabIdentity manager;
    private LabIdentity addressee;
    private LabIdentity author;
    private LabIdentity reader;
    private LabIdentity vhnSigner;
    private PKCS12Decrypter intermediary;
    private PKCS12Decrypter recipient;

    private static LabIdentity testIdentity(Path work, String role) throws Exception {
        Path keyStore = work.resolve(role + ".p12");
        String pin = UUID.randomUUID().toString();
        String keytool = Path.of(System.getProperty("java.home"), "bin", "keytool").toString();
        ProcessBuilder command = new ProcessBuilder(keytool, "-genkeypair", "-noprompt",
            "-alias", role, "-dname", "CN=Offline-" + role, "-validity", "1",
            "-keyalg", "RSA", "-keysize", "3072", "-storetype", "PKCS12",
            "-keystore", keyStore.toString(), "-storepass:env", "OSCI_TEST_PIN");
        command.environment().put("OSCI_TEST_PIN", pin);
        try {
            if (command.redirectError(ProcessBuilder.Redirect.INHERIT).start().waitFor() != 0) {
                throw new IOException("Temporäres Zertifikat konnte nicht erstellt werden.");
            }
            try (var input = Files.newInputStream(keyStore); var signing = Files.newInputStream(keyStore)) {
                var store = KeyStore.getInstance(keyStore.toFile(), pin.toCharArray());
                return new LabIdentity(new PKCS12Decrypter(input, pin), new PKCS12Signer(signing, pin, true),
                    (PrivateKey) store.getKey(role, pin.toCharArray()));
            }
        } finally {
            Files.deleteIfExists(keyStore);
        }
    }

    @BeforeAll
    void prepare(@TempDir Path temp) throws Exception {
        original = ProbePackage.read(Path.of(System.getProperty("ebo.probe.dir", "src/test/resources/probe")));
        originator = testIdentity(temp, "Absender");
        manager = testIdentity(temp, "Vermittler");
        intermediary = manager.decrypt();
        addressee = testIdentity(temp, "Empfaenger");
        recipient = addressee.decrypt();
        author = testIdentity(temp, "Autor");
        reader = testIdentity(temp, "Leser");
        vhnSigner = testIdentity(temp, "VHN-Nur-Lokaler-Test");
    }

    private StoreDelivery request(TransportI transport) throws Exception {
        var encrypted = OsciProject.encrypt(original, recipient.getCertificate());
        for (var attachment : encrypted.getAttachments()) assertTrue(attachment.isEncrypted());
        var dialog = new DialogHandler(new Originator(originator.sign(), originator.decrypt()),
            new Intermed(null, intermediary.getCertificate(), MemoryTransport.ADDRESS), transport);
        var request = new StoreDelivery(dialog, new Addressee(null, recipient.getCertificate()), "OFFLINE-TEST");
        request.addEncryptedData(encrypted);
        request.addContentContainer(VhnContainer.create(original, testXml(original.values(), "SHA-256"), NOT_A_SIGNATURE));
        return request;
    }

    @Test
    void encryptedProjectRoundTrip() throws Exception {
        var copy = new ByteArrayOutputStream();
        StoredMessage.storeMessage(request(null), copy);
        checkProject(StoredMessage.loadMessage(new ByteArrayInputStream(copy.toByteArray())));
    }

    @Test
    void encryptedTransportRoundTrip() throws Exception {
        var wire = new MemoryTransport(new MemoryTransport.Buffer(8192));
        var request = request(wire);
        var copy = new ByteArrayOutputStream();
        // OSCI serialisiert in den Testpuffer. Es existiert keine Netzwerkverbindung.
        assertThrows(MemoryTransport.NoResponse.class, () -> request.send(copy, null));
        byte[] inner = wire.unwrap(intermediary);
        assertArrayEquals(copy.toByteArray(), inner);
        var message = StoredMessage.loadMessageCheckingSignature(new ByteArrayInputStream(inner));
        assertTrue(message.isSigned());
        assertEquals(originator.sign().getCertificate(), message.getOriginator().getSignatureCertificate());
        checkProject(message);
    }

    private void checkProject(StoredMessage message) throws Exception {
        assertEquals(StoreDelivery.STORE_DELIVERY, message.getMessageType());
        assertEquals(1, message.getContentContainer().length);
        assertEquals(1, message.getEncryptedData().length);
        var encrypted = message.getEncryptedData()[0];
        assertEquals(Constants.SYMMETRIC_CIPHER_ALGORITHM_AES256_GCM, encrypted.getSymEncryptionMethod());
        assertEquals(Constants.ASYMMETRIC_CIPHER_ALGORITHM_RSA_OAEP,
            encrypted.getAsymEncryptionAlgorithm(new Reader(recipient)));
        assertThrows(IllegalArgumentException.class, () -> encrypted.decrypt(new Reader(intermediary)));
        assertThrows(IllegalArgumentException.class, () -> encrypted.decrypt(new Reader(originator.decrypt())));
        var restored = OsciProject.decrypt(encrypted, recipient);
        var vhn = VhnContainer.read(message.getContentContainer()[0], restored);
        assertArrayEquals(testXml(original.values(), "SHA-256"), vhn.xml());
        assertArrayEquals(NOT_A_SIGNATURE, vhn.signature());
        assertEquals(original.keySet(), restored.keySet());
        original.forEach((name, bytes) -> assertArrayEquals(bytes, restored.get(name)));
        System.out.printf("OSCI 1.2 hat %d Dateien in project_coco bytegleich wiederhergestellt. Kein Versand.%n", restored.size());
    }

    private static final String MESSAGE_ID = "OSCI-TEST-ID";

    private byte[] reply(Instant creation, Instant reception, boolean fetch, boolean signed, String feedback) throws Exception {
        return OfflineManager.reply(new Originator(originator.sign(), originator.decrypt()),
            new Intermed(manager.sign(), manager.decrypt()), MESSAGE_ID, creation, reception, fetch, signed, feedback);
    }

    @Test
    void receiptAndPickup(@TempDir Path temp) throws Exception {
        Instant creation = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        Instant pickup = creation.plusSeconds(10);
        var cert = manager.sign().getCertificate();
        var first = reply(creation, null, false, true, "0800");
        var waiting = reply(creation, null, true, true, "0801");
        var last = reply(creation, pickup, true, true, "0800");
        var initial = new OsciReceipt.Verified(MESSAGE_ID, creation, Optional.empty());
        assertEquals(initial, OsciReceipt.verify(first, cert, MESSAGE_ID));
        assertEquals(initial, OsciReceipt.verify(waiting, cert, MESSAGE_ID));
        assertEquals(new OsciReceipt.Verified(MESSAGE_ID, creation, Optional.of(pickup)),
            OsciReceipt.verify(last, cert, MESSAGE_ID));
        var archive = Files.write(temp.resolve("response.mime"), last);
        var pin = Files.write(temp.resolve("intermediaer.cer"), cert.getEncoded());
        assertEquals("{\"messageId\":\"OSCI-TEST-ID\",\"creation\":\"" + creation + "\",\"reception\":\"" + pickup + "\"}",
            ReceiptCli.check(new String[]{archive.toString(), pin.toString(), MESSAGE_ID}));
        for (String id : new String[]{MESSAGE_ID, "ANDERE-ID"}) {
            var command = new ProcessBuilder(Path.of(System.getProperty("java.home"), "bin", "java").toString(),
                "-cp", System.getProperty("java.class.path"), ReceiptCli.class.getName(),
                archive.toString(), pin.toString(), id);
            var process = command.redirectError(ProcessBuilder.Redirect.DISCARD).start();
            var output = new String(process.getInputStream().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
            boolean valid = MESSAGE_ID.equals(id);
            assertEquals(valid ? 0 : 1, process.waitFor());
            assertEquals(valid ? ReceiptCli.check(new String[]{archive.toString(), pin.toString(), id})
                + System.lineSeparator() : "", output);
        }
    }

    @Test
    void rejectsUntrustedOrMisassignedReceipts() throws Exception {
        var now = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        var first = reply(now, null, false, true, "0800");
        var cert = manager.sign().getCertificate();
        assertThrows(GeneralSecurityException.class, () -> OsciReceipt.verify(first, originator.sign().getCertificate(), MESSAGE_ID));
        assertThrows(IOException.class, () -> OsciReceipt.verify(first, cert, "XJUSTIZ-ID"));
        var error = reply(now, null, false, true, "9100");
        assertThrows(IOException.class, () -> OsciReceipt.verify(error, cert, MESSAGE_ID));
        var old = reply(now, now.minusSeconds(1), true, true, "0800");
        assertThrows(IOException.class, () -> OsciReceipt.verify(old, cert, MESSAGE_ID));
    }

    @Test
    void rejectsUnsignedAndModifiedReceipts() throws Exception {
        var now = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        var cert = manager.sign().getCertificate();
        for (boolean fetch : new boolean[]{false, true}) {
            var unsigned = reply(now, null, fetch, false, "0800");
            assertThrows(IOException.class, () -> OsciReceipt.verify(unsigned, cert, MESSAGE_ID));
            var signed = reply(now, fetch ? now.plusSeconds(1) : null, fetch, true, "0800");
            for (String tag : new String[]{"ds:SignatureValue", "osci:MessageId", "osci:Plain"}) {
                var xml = new String(signed, java.nio.charset.StandardCharsets.UTF_8);
                var token = "<" + tag + ">";
                int index = xml.lastIndexOf(token);
                assertTrue(index >= 0);
                index += token.length();
                char replacement = tag.endsWith("Plain") ? '1' : xml.charAt(index) == 'A' ? 'B' : 'A';
                var changed = xml.substring(0, index) + replacement + xml.substring(index + 1);
                var bytes = changed.getBytes(java.nio.charset.StandardCharsets.UTF_8);
                assertThrows(OSCIException.class, () -> OsciReceipt.verify(bytes, cert, MESSAGE_ID));
            }
        }
    }

    private byte[] cms(byte[] xml, boolean attached) throws Exception {
        return cms(xml, attached, vhnSigner);
    }

    private static byte[] cms(byte[] bytes, boolean attached, LabIdentity... identities) throws Exception {
        return LabRoundTrip.cms(bytes, attached, identities);
    }

    @Test
    void detachedCmsRequiresOriginalBytesAndPinnedSigner() throws Exception {
        var xml = testXml(original.values(), "SHA-256");
        var cert = vhnSigner.sign().getCertificate();
        var proof = new VhnContainer.UnverifiedVhn(xml, cms(xml, false));
        VhnSignature.verify(proof, cert);
        assertThrows(GeneralSecurityException.class, () -> VhnSignature.verify(proof, originator.sign().getCertificate()));
        var attached = new VhnContainer.UnverifiedVhn(xml, cms(xml, true));
        assertThrows(GeneralSecurityException.class, () -> VhnSignature.verify(attached, cert));
        xml[0] ^= 1;
        assertThrows(GeneralSecurityException.class, () -> VhnSignature.verify(proof, cert));
    }

    @Test
    void separatedRolesBothWays() throws Exception {
        checkRoles(originator, author, addressee, reader);
        checkRoles(addressee, reader, originator, author);
    }

    private byte[] transport(Map<String, byte[]> packet, LabIdentity sender, LabIdentity writer, LabIdentity mailbox, LabIdentity viewer, String id) throws Exception {
        return new LabRoundTrip(sender, manager, mailbox, writer, viewer, vhnSigner).transport(packet, id);
    }

    private void checkRoles(LabIdentity sender, LabIdentity writer, LabIdentity mailbox, LabIdentity viewer) throws Exception {
        var inner = transport(original, sender, writer, mailbox, viewer, MESSAGE_ID);
        var pins = new OsciDelivery.Pins(sender.sign().getCertificate(), mailbox.decrypt().getCertificate(),
            writer.sign().getCertificate(), vhnSigner.sign().getCertificate());
        var time = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        var response = OfflineManager.receive(inner, pins.originator(), new Intermed(manager.sign(), intermediary), time);
        var report = OsciInspection.check(new ByteArrayInputStream(inner), pins, viewer.decrypt(), response,
            manager.sign().getCertificate());
        assertEquals(MESSAGE_ID, report.receipt().messageId());
        assertEquals(time, report.receipt().creation());
        assertEquals(original.size(), report.files().size());
        for (var file : report.files()) assertEquals(original.get(file.name()).length, file.bytes());
        var result = OsciDelivery.open(new ByteArrayInputStream(inner), pins, viewer.decrypt());
        assertEquals(MESSAGE_ID, result.messageId());
        assertEquals(viewer.decrypt().getCertificate(), result.reader());
        original.forEach((name, bytes) -> assertArrayEquals(bytes, result.documents().get(name)));
        assertThrows(IOException.class, () -> OsciDelivery.open(new ByteArrayInputStream(inner), pins, mailbox.decrypt()));
        var wrong = new OsciDelivery.Pins(pins.originator(), viewer.decrypt().getCertificate(), pins.author(), pins.vhnSigner());
        assertThrows(GeneralSecurityException.class, () -> OsciDelivery.open(new ByteArrayInputStream(inner), wrong, viewer.decrypt()));
        var wrongAuthor = new OsciDelivery.Pins(pins.originator(), pins.addressee(), pins.originator(), pins.vhnSigner());
        assertThrows(IOException.class, () -> OsciDelivery.open(new ByteArrayInputStream(inner), wrongAuthor, viewer.decrypt()));
        var wrongSigner = new OsciDelivery.Pins(pins.originator(), pins.addressee(), pins.author(), pins.originator());
        assertThrows(GeneralSecurityException.class, () -> OsciDelivery.open(new ByteArrayInputStream(inner), wrongSigner, viewer.decrypt()));
    }

    @Test
    void basisAndDetachedFilesRoundTrip() throws Exception {
        var pins = new OsciDelivery.Pins(originator.sign().getCertificate(), recipient.getCertificate(),
            author.sign().getCertificate(), vhnSigner.sign().getCertificate());
        for (var packet : java.util.List.of(ProjectFormatTest.basis(), ProjectFormatTest.signedFiles())) {
            var inner = transport(packet, originator, author, addressee, reader, MESSAGE_ID);
            var result = OsciDelivery.open(new ByteArrayInputStream(inner), pins, reader.decrypt());
            assertEquals(packet.keySet(), result.documents().keySet());
            packet.forEach((name, bytes) -> assertArrayEquals(bytes, result.documents().get(name)));
        }
    }

    @Nested
    @TestInstance(TestInstance.Lifecycle.PER_CLASS)
    class DocumentChecks {
        private LabIdentity signer;
        private Map<String, byte[]> packet;
        private Map<String, X509Certificate> signers;
        private static final String DOCUMENT = "01_Plan.pdf";
        private static final String SIGNATURE = DOCUMENT + ".p7s";

        @BeforeAll
        void prepareSigner(@TempDir Path temp) throws Exception {
            signer = testIdentity(temp, "Dokument-Test");
        }

        @BeforeEach
        void signFiles() throws Exception {
            packet = ProjectFormatTest.signedFiles();
            signers = new HashMap<>();
            for (var file : packet.keySet()) {
                if (!file.endsWith(".p7s") && !file.endsWith(".pkcs7")) continue;
                var name = file.substring(0, file.lastIndexOf('.'));
                var bytes = ("Testdaten " + name).getBytes(java.nio.charset.StandardCharsets.UTF_8);
                packet.put(name, bytes);
                packet.put(file, cms(bytes, false, signer));
                signers.put(file, signer.sign().getCertificate());
            }
        }

        @Test
        void verifiesAllDetachedSignaturesOnTheSameDelivery() throws Exception {
            var inner = transport(packet, originator, author, addressee, reader, MESSAGE_ID);
            var pins = new OsciDelivery.Pins(originator.sign().getCertificate(), recipient.getCertificate(),
                author.sign().getCertificate(), vhnSigner.sign().getCertificate());
            var response = OfflineManager.receive(inner, pins.originator(), new Intermed(manager.sign(), intermediary),
                Instant.now().truncatedTo(ChronoUnit.SECONDS));
            var report = OsciInspection.checkWithDocumentSignatures(new ByteArrayInputStream(inner), pins,
                reader.decrypt(), response, manager.sign().getCertificate(), signers);
            assertEquals(MESSAGE_ID, report.order().receipt().messageId());
            assertEquals(6, report.signatures().size());
            assertEquals(DocumentSignatures.verify(packet, signers), report.signatures());
            for (var item : report.signatures()) {
                assertEquals(signer.sign().getCertificate(), item.signer());
                assertEquals(item.document(), item.signature().substring(0, item.signature().lastIndexOf('.')));
                var digest = MessageDigest.getInstance("SHA-256").digest(packet.get(item.document()));
                assertEquals(HexFormat.of().formatHex(digest), item.sha256());
            }
            signers.put(SIGNATURE, pins.vhnSigner());
            assertThrows(GeneralSecurityException.class, () -> OsciInspection.checkWithDocumentSignatures(
                new ByteArrayInputStream(inner), pins, reader.decrypt(), response, manager.sign().getCertificate(), signers));
        }

        @Test
        void rejectsChangesToDocumentAndSignature() {
            packet.get(DOCUMENT)[0] ^= 1;
            assertThrows(GeneralSecurityException.class, () -> DocumentSignatures.verify(packet, signers));
            packet.get(DOCUMENT)[0] ^= 1;
            packet.put(SIGNATURE, packet.get("02_Bild.tif.p7s"));
            assertThrows(GeneralSecurityException.class, () -> DocumentSignatures.verify(packet, signers));
            packet.put(SIGNATURE, packet.get(DOCUMENT + ".pkcs7").clone());
            var changed = packet.get(SIGNATURE);
            changed[changed.length - 1] ^= 1;
            assertThrows(GeneralSecurityException.class, () -> DocumentSignatures.verify(packet, signers));
        }

        @Test
        void rejectsAttachedMultipleAndOversizeCms() throws Exception {
            var value = ContentInfo.getInstance(packet.get(SIGNATURE));
            packet.put(SIGNATURE, new ContentInfo(CMSObjectIdentifiers.data, value.getContent()).getEncoded());
            assertThrows(GeneralSecurityException.class, () -> DocumentSignatures.verify(packet, signers));
            packet.put(SIGNATURE, cms(packet.get(DOCUMENT), true, signer));
            assertThrows(GeneralSecurityException.class, () -> DocumentSignatures.verify(packet, signers));
            packet.put(SIGNATURE, cms(packet.get(DOCUMENT), false, signer, author));
            assertThrows(GeneralSecurityException.class, () -> DocumentSignatures.verify(packet, signers));
            packet.put(SIGNATURE, new byte[1024 * 1024 + 1]);
            assertThrows(IOException.class, () -> DocumentSignatures.verify(packet, signers));
        }

        @Test
        void requiresExactPinsAndReportsNoSignaturesForUnsignedFiles() throws Exception {
            assertTrue(DocumentSignatures.verify(ProjectFormatTest.basis(), Map.of()).isEmpty());
            assertThrows(GeneralSecurityException.class, () -> DocumentSignatures.verify(ProjectFormatTest.basis(), signers));
            assertThrows(GeneralSecurityException.class, () -> DocumentSignatures.verify(packet, Map.of()));
            signers.put(SIGNATURE, author.sign().getCertificate());
            assertThrows(GeneralSecurityException.class, () -> DocumentSignatures.verify(packet, signers));
            signers.put("Unbekannt.pdf.p7s", signers.remove(SIGNATURE));
            assertThrows(GeneralSecurityException.class, () -> DocumentSignatures.verify(packet, signers));
            packet.remove(SIGNATURE);
            assertThrows(IOException.class, () -> DocumentSignatures.verify(packet, signers));
        }
    }

    @Test
    @EnabledIfSystemProperty(named = "ebo.demo", matches = "true")
    void demoReport() throws Exception {
        assertNotNull(System.getProperty("ebo.probe.dir"), "Explizites synthetisches Paket erforderlich.");
        var target = Path.of(System.getProperty("ebo.report", ""));
        assertTrue(target.isAbsolute() && !Files.exists(target), "Neuer absoluter Protokollpfad erforderlich.");
        var result = new LabRoundTrip(originator, manager, addressee, author, reader, vhnSigner).run(original);
        var report = result.report();
        var id = report.receipt().messageId();
        var accepted = OsciReceipt.verify(result.store(), manager.sign().getCertificate(), id);
        assertTrue(accepted.reception().isEmpty());
        assertEquals(accepted.creation(), report.receipt().creation());
        assertTrue(report.receipt().reception().isPresent());
        assertEquals(report.receipt(), OsciReceipt.verify(result.pickup(), manager.sign().getCertificate(), id));
        assertEquals(original.keySet(), result.restored().keySet());
        original.forEach((name, bytes) -> assertArrayEquals(bytes, result.restored().get(name)));
        DemoReport.write(target, report, result.restored());
    }
}
