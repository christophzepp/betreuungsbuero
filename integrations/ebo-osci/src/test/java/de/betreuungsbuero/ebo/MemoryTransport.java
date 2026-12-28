package de.betreuungsbuero.ebo;

import de.osci.helper.MIMEParser;
import de.osci.helper.SymCipherInputStream;
import de.osci.osci12.common.Constants;
import de.osci.osci12.encryption.Crypto;
import de.osci.osci12.encryption.EncryptedDataBuilder;
import de.osci.osci12.extinterfaces.TransportI;
import de.osci.osci12.extinterfaces.crypto.Decrypter;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.util.Arrays;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;

import java.util.Objects;

/** Testadapter für den ausschließlich lokal erzeugten binären OSCI-Umschlag. */
record MemoryTransport(Buffer buffer) implements TransportI {
    static final class Buffer extends ByteArrayOutputStream {
        Buffer(int capacity) { super(capacity); }
        InputStream input() { return new ByteArrayInputStream(buf, 0, count); }
    }

    private static void expect(Object required, Object actual) {
        if (!Objects.equals(required, actual)) throw new IllegalStateException("Unerwarteter OSCI-Testumschlag.");
    }

    static final URI ADDRESS = URI.create("urn:offline:intermediaer");
    static final class NoResponse extends IOException {}

    public String getVersion() { return "1"; }
    public String getVendor() { return "Test"; }
    public TransportI newInstance() { return new MemoryTransport(buffer); }
    public boolean isOnline(URI uri) { return false; }
    public long getContentLength() { return -1; }

    public OutputStream getConnection(URI uri, long length) {
        expect(ADDRESS, uri);
        expect(0, buffer.size());
        return buffer;
    }

    public InputStream getResponseStream() throws IOException {
        // Hier endet der Testdialog. Es wird keine Eingangsbestätigung simuliert.
        throw new NoResponse();
    }

    byte[] unwrap(Decrypter intermediary) throws Exception {
        var mime = new MIMEParser(buffer.input());
        var parser = DocumentBuilderFactory.newDefaultNSInstance();
        parser.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        parser.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        parser.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        parser.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
        var soap = parser.newDocumentBuilder().parse(mime.getNextStream());
        var nodes = soap.getElementsByTagNameNS("http://www.w3.org/2001/04/xmlenc#", "EncryptedData");
        expect(1, nodes.getLength());
        var xml = new ByteArrayOutputStream();
        var factory = TransformerFactory.newDefaultInstance();
        factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_STYLESHEET, "");
        factory.newTransformer().transform(new DOMSource(nodes.item(0)), new StreamResult(xml));

        var data = EncryptedDataBuilder.createFromXmlBytes(xml.toByteArray());
        var payload = mime.getNextStream();
        expect("cid:" + payload.getContentID(), data.getCipherData().getCipherReference().getURI());
        expect("binary", payload.getEncoding());
        expect(Constants.SYMMETRIC_CIPHER_ALGORITHM_AES256_GCM, data.getEncryptionMethodAlgorithm());
        expect(1, data.getKeyInfo().getEncryptedKeys().length);
        var key = data.getKeyInfo().getEncryptedKeys()[0];
        expect(Constants.ASYMMETRIC_CIPHER_ALGORITHM_RSA_OAEP, key.getEncryptionMethodAlgorithm());
        expect(intermediary.getCertificate(), key.getKeyInfo().getX509Data().getX509Certificate());
        byte[] keyBytes;
        try (var cipher = key.getCipherData().getCipherValue().getCipherValueStream()) {
            keyBytes = intermediary.decrypt(cipher.readAllBytes(), key.mgfAlgorithm, key.digestAlgorithm);
        }
        try (var clear = new SymCipherInputStream(payload,
                Crypto.createSymKey(keyBytes, data.getEncryptionMethodAlgorithm()),
                data.getEncryptionMethodAlgorithm(), data.getIvLength(), false)) {
            return clear.readAllBytes();
        } finally {
            Arrays.fill(keyBytes, (byte) 0);
        }
    }
}
