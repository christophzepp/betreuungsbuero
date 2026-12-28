package de.betreuungsbuero.ebo;

import de.osci.osci12.common.Constants;
import de.osci.osci12.common.DialogHandler;
import de.osci.osci12.messageparts.EncryptedDataOSCI;
import de.osci.osci12.messagetypes.OfflineManager;
import de.osci.osci12.messagetypes.StoreDelivery;
import de.osci.osci12.roles.Addressee;
import de.osci.osci12.roles.Author;
import de.osci.osci12.roles.Intermed;
import de.osci.osci12.roles.Originator;
import de.osci.osci12.roles.Reader;
import java.io.ByteArrayInputStream;
import java.io.OutputStream;
import java.security.GeneralSecurityException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.Map;
import java.util.UUID;
import org.bouncycastle.cms.CMSProcessableByteArray;
import org.bouncycastle.cms.CMSSignedDataGenerator;
import org.bouncycastle.cms.jcajce.JcaSignerInfoGeneratorBuilder;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.bouncycastle.operator.jcajce.JcaDigestCalculatorProviderBuilder;

/** Derselbe isolierte OSCI-Testdialog für die lokale Probe und den LAB-Dienst. */
record LabRoundTrip(LabIdentity originator, LabIdentity manager, LabIdentity addressee, LabIdentity author,
                    LabIdentity reader, LabIdentity vhnSigner) {
    record Result(OsciInspection.Report report, Map<String, byte[]> restored, byte[] store, byte[] pickup) {
        String json() throws Exception {
            return DemoReport.render(report, restored, store, pickup);
        }
    }

    static LabRoundTrip create() throws Exception {
        return new LabRoundTrip(LabIdentity.create("Absender"), LabIdentity.create("Vermittler"),
            LabIdentity.create("Empfaenger"), LabIdentity.create("Autor"), LabIdentity.create("Leser"),
            LabIdentity.create("VHN-Nur-Lokaler-Test"));
    }

    static byte[] cms(byte[] bytes, boolean attached, LabIdentity... identities) throws Exception {
        var generator = new CMSSignedDataGenerator();
        var builder = new JcaSignerInfoGeneratorBuilder(new JcaDigestCalculatorProviderBuilder().build());
        for (var identity : identities) {
            var signer = new JcaContentSignerBuilder("SHA256withRSA").build(identity.key());
            generator.addSignerInfoGenerator(builder.build(signer, identity.sign().getCertificate()));
        }
        return generator.generate(new CMSProcessableByteArray(bytes), attached).getEncoded();
    }

    byte[] transport(Map<String, byte[]> packet, String id) throws Exception {
        // Reserve für die MIME-Struktur. Keine zweite Kopie des inneren Auftrags beim Senden anlegen.
        int capacity = packet.values().stream().mapToInt(b -> b.length).sum() + 65536 + packet.size() * 4096;
        var wire = new MemoryTransport(new MemoryTransport.Buffer(capacity));
        var dialog = new DialogHandler(new Originator(originator.sign(), originator.decrypt()),
            new Intermed(null, manager.decrypt().getCertificate(), MemoryTransport.ADDRESS), wire);
        var request = new StoreDelivery(dialog, new Addressee(null, addressee.decrypt().getCertificate()), id);
        var project = OsciProject.pack(packet);
        project.sign(new Author(author.sign(), author.decrypt()));
        var encrypted = new EncryptedDataOSCI(Constants.SYMMETRIC_CIPHER_ALGORITHM_AES256_GCM, project);
        encrypted.encrypt(new Reader(reader.decrypt().getCertificate()), Constants.ASYMMETRIC_CIPHER_ALGORITHM_RSA_OAEP);
        request.addEncryptedData(encrypted);
        var xml = LabVhn.testXml(packet.values(), "SHA-256");
        request.addContentContainer(VhnContainer.create(packet, xml, cms(xml, false, vhnSigner)));
        try {
            request.send(OutputStream.nullOutputStream(), null);
            throw new IllegalStateException("Unerwartete Antwort des Speicheradapters.");
        } catch (MemoryTransport.NoResponse expected) {
            return wire.unwrap(manager.decrypt());
        }
    }

    Result run(Map<String, byte[]> original) throws Exception {
        var id = "OSCI-DEMO-" + UUID.randomUUID();
        var inner = transport(original, id);
        var pins = new OsciDelivery.Pins(originator.sign().getCertificate(), addressee.decrypt().getCertificate(),
            author.sign().getCertificate(), vhnSigner.sign().getCertificate());
        var managerCert = manager.sign().getCertificate();
        var receipt = OfflineManager.receive(inner, pins.originator(), new Intermed(manager.sign(), manager.decrypt()),
            Instant.now().truncatedTo(ChronoUnit.SECONDS));
        var accepted = OsciReceipt.verify(receipt, managerCert, id);
        if (accepted.reception().isPresent()) throw new GeneralSecurityException("Unerwartete Abholung.");

        var delivery = OsciDelivery.open(new ByteArrayInputStream(inner), pins, reader.decrypt());
        if (!id.equals(delivery.messageId()) || !original.keySet().equals(delivery.documents().keySet())) {
            throw new GeneralSecurityException("Abweichende Nachricht.");
        }
        for (var file : original.entrySet()) {
            if (!Arrays.equals(file.getValue(), delivery.documents().get(file.getKey()))) {
                throw new GeneralSecurityException("Abweichende Datei.");
            }
        }
        var pickup = OfflineManager.reply(new Originator(originator.sign(), originator.decrypt()),
            new Intermed(manager.sign(), manager.decrypt()), delivery.messageId(), accepted.creation(),
            Instant.now().truncatedTo(ChronoUnit.SECONDS), true, true, "0800");
        var report = OsciInspection.analyze(delivery, pickup, managerCert);
        if (!accepted.messageId().equals(report.receipt().messageId()) ||
            !accepted.creation().equals(report.receipt().creation()) || report.receipt().reception().isEmpty()) {
            throw new GeneralSecurityException("Abweichender Laufzettel.");
        }
        return new Result(report, delivery.documents(), receipt, pickup);
    }
}
