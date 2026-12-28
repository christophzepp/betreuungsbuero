package de.betreuungsbuero.ebo;

import com.fasterxml.jackson.databind.JsonNode;
import eu.europa.esig.dss.cades.CAdESSignatureParameters;
import eu.europa.esig.dss.cades.signature.CAdESService;
import eu.europa.esig.dss.enumerations.DigestAlgorithm;
import eu.europa.esig.dss.enumerations.SignatureAlgorithm;
import eu.europa.esig.dss.enumerations.SignatureLevel;
import eu.europa.esig.dss.enumerations.SignaturePackaging;
import eu.europa.esig.dss.model.InMemoryDocument;
import eu.europa.esig.dss.model.SignatureValue;
import eu.europa.esig.dss.model.ToBeSigned;
import eu.europa.esig.dss.model.x509.CertificateToken;
import eu.europa.esig.dss.pades.PAdESSignatureParameters;
import eu.europa.esig.dss.pades.signature.PAdESService;
import eu.europa.esig.dss.signature.AbstractSignatureParameters;
import eu.europa.esig.dss.spi.validation.CommonCertificateVerifier;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigInteger;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.Signature;
import java.time.Instant;
import java.util.Arrays;
import java.util.Date;
import java.util.HexFormat;
import javax.security.auth.x500.X500Principal;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdfwriter.compress.CompressParameters;
import org.bouncycastle.asn1.ASN1InputStream;
import org.bouncycastle.asn1.x509.BasicConstraints;
import org.bouncycastle.asn1.x509.Extension;
import org.bouncycastle.asn1.x509.KeyUsage;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.cms.CMSException;
import org.bouncycastle.cms.CMSProcessableByteArray;
import org.bouncycastle.cms.CMSSignedData;
import org.bouncycastle.cms.jcajce.JcaSimpleSignerInfoVerifierBuilder;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;

import static java.nio.charset.StandardCharsets.ISO_8859_1;
import static org.junit.jupiter.api.Assertions.*;

/** Ephemere Testidentität und synthetische Dokumente, ohne externe Vertrauensquellen oder Netzwerk. */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SignatureServiceTest {
    private static final String TITLE = "LAB-Dokument-123";
    private static final String SIGNER = "LAB-Signierer";
    private static final byte[] EMPTY = new byte[0];

    private KeyPair keys;
    private CertificateToken token;
    private byte[] pdf;
    private byte[] pades;
    private byte[] cades;

    @BeforeAll
    void prepare() throws Exception {
        var generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(3072);
        keys = generator.generateKeyPair();
        var name = new X500Principal("CN=" + SIGNER);
        var now = Instant.now();
        var builder = new JcaX509v3CertificateBuilder(name, BigInteger.valueOf(43017),
            Date.from(now.minusSeconds(60)), Date.from(now.plusSeconds(3600)), name, keys.getPublic());
        builder.addExtension(Extension.basicConstraints, true, new BasicConstraints(false));
        builder.addExtension(Extension.keyUsage, true, new KeyUsage(KeyUsage.digitalSignature | KeyUsage.nonRepudiation));
        var signer = new JcaContentSignerBuilder("SHA256withRSA").build(keys.getPrivate());
        token = new CertificateToken(new JcaX509CertificateConverter().getCertificate(builder.build(signer)));

        try (var doc = new PDDocument()) {
            doc.addPage(new PDPage());
            doc.getDocumentInformation().setTitle(TITLE);
            var bytes = new ByteArrayOutputStream();
            doc.save(bytes, CompressParameters.NO_COMPRESSION);
            pdf = bytes.toByteArray();
        }
        var document = new InMemoryDocument(pdf, "Test.pdf");
        var service = new PAdESService(offline());
        var parameters = new PAdESSignatureParameters();
        configure(parameters, SignatureLevel.PAdES_BASELINE_B, SignaturePackaging.ENVELOPED);
        var signed = sign(service.getDataToSign(document, parameters));
        try (var in = service.signDocument(document, parameters, signed).openStream()) {
            pades = in.readAllBytes();
        }
        cades = cms(pdf, SignaturePackaging.DETACHED);
    }

    private static CommonCertificateVerifier offline() {
        var verifier = new CommonCertificateVerifier(true);
        verifier.setAIASource(null);
        verifier.setCrlSource(null);
        verifier.setOcspSource(null);
        verifier.setCheckRevocationForUntrustedChains(false);
        return verifier;
    }

    private void configure(AbstractSignatureParameters<?> parameters, SignatureLevel level, SignaturePackaging packaging) {
        parameters.setSignatureLevel(level);
        parameters.setSignaturePackaging(packaging);
        parameters.setSigningCertificate(token);
        parameters.setCertificateChain(token);
        parameters.setDigestAlgorithm(DigestAlgorithm.SHA256);
    }

    private SignatureValue sign(ToBeSigned data) throws Exception {
        var signer = Signature.getInstance("SHA256withRSA");
        signer.initSign(keys.getPrivate());
        signer.update(data.getBytes());
        return new SignatureValue(SignatureAlgorithm.RSA_SHA256, signer.sign());
    }

    private byte[] cms(byte[] bytes, SignaturePackaging packaging) throws Exception {
        var document = new InMemoryDocument(bytes, "Test.pdf");
        var service = new CAdESService(offline());
        var parameters = new CAdESSignatureParameters();
        configure(parameters, SignatureLevel.CAdES_BASELINE_B, packaging);
        var value = sign(service.getDataToSign(document, parameters));
        try (var in = service.signDocument(document, parameters, value).openStream()) {
            return in.readAllBytes();
        }
    }

    private static byte[] changed(byte[] bytes) {
        byte[] copy = bytes.clone();
        int at = new String(copy, ISO_8859_1).indexOf(TITLE);
        assertTrue(at >= 0);
        copy[at] = 'X';
        return copy;
    }

    private static String hash(byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }

    private static JsonNode inspect(byte[] data, byte[] signature) throws Exception {
        var result = SignatureService.inspect(data, signature);
        JsonNode node = SignatureService.json.readTree(SignatureService.json.writeValueAsBytes(result));
        assertEquals("offline", node.required("mode").textValue());
        assertFalse(node.required("qesVerified").booleanValue());
        assertTrue(node.required("qesVerified").isBoolean());
        assertEquals(hash(data), node.required("sha256").textValue());
        assertEquals(signature.length == 0 ? "" : hash(signature), node.required("signatureHash").textValue());
        assertTrue(node.required("signatures").isArray());
        return node;
    }

    private static JsonNode oneSignature(JsonNode result, SignatureLevel format) throws Exception {
        assertEquals(1, result.get("signatures").size());
        var item = result.get("signatures").get(0);
        assertEquals(format.name(), item.required("format").textValue());
        assertTrue(item.required("integrity").isBoolean());
        assertEquals(SIGNER, item.required("subject").textValue());
        assertEquals("43017", item.required("serial").asText());
        assertTrue(item.required("signingTime").longValue() > 0);
        var factory = DocumentBuilderFactory.newDefaultNSInstance();
        factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
        var xml = result.required("report").textValue().getBytes(java.nio.charset.StandardCharsets.UTF_8);
        var report = factory.newDocumentBuilder().parse(new ByteArrayInputStream(xml));
        assertEquals("SimpleReport", report.getDocumentElement().getLocalName());
        var signature = report.getElementsByTagNameNS("*", "Signature");
        assertEquals(1, signature.getLength());
        assertTrue(signature.item(0).getTextContent().contains(item.required("indication").textValue()));
        return item;
    }

    private static void intactWithoutTrust(JsonNode item) {
        assertTrue(item.get("integrity").booleanValue());
        assertEquals("INDETERMINATE", item.get("indication").asText());
        assertEquals("NO_CERTIFICATE_CHAIN_FOUND", item.required("detail").asText());
    }

    private static void digestMismatch(JsonNode item) {
        assertFalse(item.get("integrity").booleanValue());
        assertEquals("TOTAL_FAILED", item.get("indication").asText());
        assertEquals("HASH_FAILURE", item.required("detail").asText());
    }

    private void verifyCms(byte[] signedBytes, byte[] signature) throws Exception {
        var cms = new CMSSignedData(new CMSProcessableByteArray(signedBytes), signature);
        assertEquals(1, cms.getSignerInfos().size());
        var signer = cms.getSignerInfos().getSigners().iterator().next();
        assertTrue(signer.verify(new JcaSimpleSignerInfoVerifierBuilder().build(token.getCertificate())));
    }

    @Test
    void padesCoversTheOriginalPdfRevision() throws Exception {
        try (var document = Loader.loadPDF(pades)) {
            assertEquals(1, document.getSignatureDictionaries().size());
            var signature = document.getSignatureDictionaries().getFirst();
            assertEquals("ETSI.CAdES.detached", signature.getSubFilter());
            var range = signature.getByteRange();
            assertEquals(0, range[0]);
            assertEquals(pades.length, range[2] + range[3]);
            try (var contents = new ASN1InputStream(signature.getContents(pades))) {
                verifyCms(signature.getSignedContent(pades), contents.readObject().getEncoded());
            }
        }
        intactWithoutTrust(oneSignature(inspect(pades, EMPTY), SignatureLevel.PAdES_BASELINE_B));
    }

    @Test
    void detachedCadesBindsToTheOriginalBytes() throws Exception {
        assertTrue(new CMSSignedData(cades).isDetachedSignature());
        verifyCms(pdf, cades);
        intactWithoutTrust(oneSignature(inspect(pdf, cades), SignatureLevel.CAdES_BASELINE_B));
    }

    @Test
    void changingBytesInSignedPdfBreaksIntegrity() throws Exception {
        byte[] altered = changed(pades);
        try (var document = Loader.loadPDF(altered)) {
            assertNotEquals(TITLE, document.getDocumentInformation().getTitle());
        }
        digestMismatch(oneSignature(inspect(altered, EMPTY), SignatureLevel.PAdES_BASELINE_B));
    }

    @Test
    void detachedCadesRejectsEditedAndOtherDocument() throws Exception {
        digestMismatch(oneSignature(inspect(changed(pdf), cades), SignatureLevel.CAdES_BASELINE_B));
        digestMismatch(oneSignature(inspect(pades, cades), SignatureLevel.CAdES_BASELINE_B));
    }

    @Test
    void changingTheDetachedSignatureValueBreaksIntegrity() throws Exception {
        var info = new CMSSignedData(cades).getSignerInfos().getSigners().iterator().next();
        var altered = cades.clone();
        int at = new String(altered, ISO_8859_1).indexOf(new String(info.getSignature(), ISO_8859_1));
        assertTrue(at >= 0);
        altered[at] ^= 1;
        var item = oneSignature(inspect(pdf, altered), SignatureLevel.CAdES_BASELINE_B);
        assertEquals("SIG_CRYPTO_FAILURE", item.required("detail").textValue());
        assertFalse(item.get("integrity").booleanValue());
        assertEquals("TOTAL_FAILED", item.get("indication").textValue());
    }

    @Test
    void unsignedPdfHasNoPositiveResult() throws Exception {
        var result = inspect(pdf, EMPTY);
        assertTrue(result.get("signatures").isEmpty());
        assertFalse(result.has("report"));
    }

    @Test
    void rejectsEncapsulatedContentInDetachedSlot() throws Exception {
        byte[] attached = cms(pdf, SignaturePackaging.ENVELOPING);
        assertNotNull(new CMSSignedData(attached).getSignedContent());
        assertThrows(IOException.class, () -> inspect(pdf, attached));
    }

    @Test
    void rejectsTruncatedCms() {
        var incomplete = Arrays.copyOf(cades, cades.length / 2);
        assertThrows(CMSException.class, () -> inspect(pdf, incomplete));
    }

    @Test
    void laterPdfRevisionLeavesTheEarlierSignedBytesIntact() throws Exception {
        var out = new ByteArrayOutputStream();
        try (var document = Loader.loadPDF(pades)) {
            var info = document.getDocumentInformation();
            info.setTitle("LAB-Nachtrag");
            info.getCOSObject().setNeedToBeUpdated(true);
            document.saveIncremental(out);
        }
        byte[] next = out.toByteArray();
        assertTrue(next.length > pades.length);
        assertArrayEquals(pades, Arrays.copyOf(next, pades.length));
        try (var document = Loader.loadPDF(next)) {
            assertEquals("LAB-Nachtrag", document.getDocumentInformation().getTitle());
        }
        var result = inspect(next, EMPTY);
        // Die frühere Revision ist unverändert. Die Integrität sagt nichts über die spätere Ergänzung aus.
        assertNotEquals(hash(pades), result.get("sha256").textValue());
        intactWithoutTrust(oneSignature(result, SignatureLevel.PAdES_BASELINE_B));
    }

    @Test
    void handlerUsesTheExactDocumentBoundary() throws Exception {
        var detached = new SignatureRequest(pdf, cades).send(200);
        assertEquals(hash(pdf), detached.required("sha256").textValue());
        assertEquals(hash(cades), detached.required("signatureHash").textValue());
        assertFalse(detached.required("qesVerified").booleanValue());
        intactWithoutTrust(oneSignature(detached, SignatureLevel.CAdES_BASELINE_B));
        var embedded = new SignatureRequest(pades, EMPTY).send(200);
        assertEquals(hash(pades), embedded.required("sha256").textValue());
        assertEquals("", embedded.required("signatureHash").textValue());
        assertFalse(embedded.required("qesVerified").booleanValue());
        intactWithoutTrust(oneSignature(embedded, SignatureLevel.PAdES_BASELINE_B));
    }

    @Test
    void handlerRejectsInvalidInputAndRecovers() throws Exception {
        var incomplete = new SignatureRequest(pdf, cades);
        incomplete.getRequestHeaders().set("Content-Length", Integer.toString(pdf.length + cades.length + 1));
        incomplete.send(422);
        var oversized = new SignatureRequest(pdf, EMPTY);
        oversized.getRequestHeaders().set("Content-Length", Integer.toString(SignatureService.MAX + 1));
        oversized.send(413);
        var oversizedCms = new SignatureRequest(pdf, EMPTY);
        oversizedCms.getRequestHeaders().set("Content-Length", Integer.toString(pdf.length + 16_777_217));
        oversizedCms.send(413);
        new SignatureRequest(pdf, Arrays.copyOf(cades, cades.length / 2)).send(422);
        assertTrue(new SignatureRequest(pdf, EMPTY).send(200).get("signatures").isEmpty());
    }

    @Test
    void handlerRejectsUnauthenticatedAndConcurrentRequests() throws Exception {
        var noAuth = new SignatureRequest(pdf, EMPTY);
        noAuth.getRequestHeaders().remove("Authorization");
        noAuth.send(401);
        assertTrue(SignatureService.permit.tryAcquire());
        try {
            new SignatureRequest(pdf, cades).send(503);
        } finally {
            SignatureService.permit.release();
        }
    }
}
