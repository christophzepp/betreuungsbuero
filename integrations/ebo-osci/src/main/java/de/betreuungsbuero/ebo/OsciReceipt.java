package de.betreuungsbuero.ebo;

import de.osci.helper.MIMEParser;
import de.osci.osci12.OSCIException;
import de.osci.osci12.messageparts.Timestamp;
import de.osci.osci12.messagetypes.OSCIMessage;
import de.osci.osci12.messagetypes.StoredMessage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.security.cert.X509Certificate;
import java.time.Instant;
import java.util.Date;
import java.util.HashSet;
import java.util.Optional;
import javax.xml.parsers.ParserConfigurationException;
import org.w3c.dom.Element;
import org.xml.sax.SAXException;

/** Schmaler Archivprüfer für genau einen Laufzettel in einer signierten OSCI-Antwort. */
public final class OsciReceipt {
    static final int MAX_BYTES = 2 * 1024 * 1024;
    private static final String SOAP = "http://schemas.xmlsoap.org/soap/envelope/";
    private static final String OSCI = "http://www.osci.de/2002/04/osci";
    private static final String DS = "http://www.w3.org/2000/09/xmldsig#";

    public record Verified(String messageId, Instant creation, Optional<Instant> reception) {}

    private OsciReceipt() {}

    /** Erwartet den signierten inneren MIME-Umschlag und einen unabhängig geprüften Zertifikats-Pin. */
    public static Verified verify(byte[] archive, X509Certificate expectedManager, String expectedMessageId)
            throws IOException, GeneralSecurityException, OSCIException, SAXException {
        if (archive == null || archive.length == 0 || archive.length > MAX_BYTES || expectedManager == null ||
                expectedMessageId == null || expectedMessageId.isBlank()) {
            throw new IOException("Unvollständige Prüfdaten oder zu große OSCI-Antwort.");
        }
        byte[] response = archive.clone();
        expectedManager.checkValidity();
        boolean fetch = checkStructure(response);
        var message = StoredMessage.loadMessageCheckingSignature(new ByteArrayInputStream(response));
        int type = fetch ? OSCIMessage.RESPONSE_TO_FETCH_PROCESS_CARD : OSCIMessage.RESPONSE_TO_STORE_DELIVERY;
        if (message.getMessageType() != type || !message.isSigned() || message.hasWeakSignature(new Date()) ||
                message.getIntermediary() == null ||
                !expectedManager.equals(message.getIntermediary().getSignatureCertificate())) {
            throw new GeneralSecurityException("Keine verifizierte Antwort des erwarteten OSCI-Managers.");
        }
        var feedback = message.getFeedback();
        if (feedback == null || feedback.length != 1 ||
                !("0800".equals(feedback[0][1]) || "0801".equals(feedback[0][1]))) {
            throw new IOException("Keine eindeutige Erfolgsmeldung.");
        }
        var card = message.getProcessCardBundle();
        if (card == null || !expectedMessageId.equals(card.getMessageId())) {
            throw new IOException("Falsche MessageId im OSCI-Laufzettel.");
        }
        Instant creation = plain(card.getCreation());
        Instant reception = card.getReception() == null ? null : plain(card.getReception());
        if (reception != null && (!fetch || reception.isBefore(creation))) {
            throw new IOException("Unzulässige Zeitangabe zur Abholung.");
        }
        return new Verified(card.getMessageId(), creation, Optional.ofNullable(reception));
    }

    private static Instant plain(Timestamp timestamp) throws IOException {
        if (timestamp == null || timestamp.getTimeStamp() == null || timestamp.getAlgorithm() != null) {
            throw new IOException("Einfacher OSCI-Zeitstempel fehlt.");
        }
        return Instant.parse(timestamp.getTimeStamp());
    }

    private static Element one(Element parent, String ns, String name) throws IOException {
        var nodes = parent.getOwnerDocument().getElementsByTagNameNS(ns, name);
        if (nodes.getLength() != 1 || nodes.item(0).getParentNode() != parent) {
            throw new IOException("Fehlendes oder mehrdeutiges Element im Laufzettelprofil: " + name);
        }
        return (Element) nodes.item(0);
    }

    // Die Bibliothek behandelt Signaturen als optional. Vor der Kryptoprüfung nur die
    // erwartete Struktur mit eindeutigen IDs und signiertem Laufzettel akzeptieren.
    private static boolean checkStructure(byte[] archive) throws IOException, SAXException {
        var mime = new MIMEParser(new ByteArrayInputStream(archive));
        var part = mime.getNextStream();
        if (part == null) throw new IOException("Fehlende SOAP-Nachricht.");
        Element root;
        try {
            root = ProjectFiles.secureBuilder().parse(new ByteArrayInputStream(part.readAllBytes())).getDocumentElement();
        } catch (ParserConfigurationException ex) {
            throw new IOException("Sicherer XML-Parser fehlt.", ex);
        }
        if (mime.getNextStream() != null || !SOAP.equals(root.getNamespaceURI()) || !"Envelope".equals(root.getLocalName())) {
            throw new IOException("Es wird genau eine OSCI-Antwort erwartet.");
        }
        var header = one(root, SOAP, "Header");
        var body = one(root, SOAP, "Body");
        var signature = one(header, OSCI, "SupplierSignature");
        var ids = new HashSet<String>();
        var nodes = root.getOwnerDocument().getElementsByTagName("*");
        for (int i = 0; i < nodes.getLength(); i++) {
            var e = (Element) nodes.item(i);
            if (e.hasAttribute("Id") && !ids.add(e.getAttribute("Id"))) throw new IOException("Doppelte ID.");
        }
        boolean fetch = root.getElementsByTagNameNS(OSCI, "responseToFetchProcessCard").getLength() != 0;
        var response = fetch ? one(body, OSCI, "responseToFetchProcessCard") : one(header, OSCI, "responseToStoreDelivery");
        one(response, OSCI, "Feedback");
        var bundle = one(response, OSCI, "ProcessCardBundle");
        one(bundle, OSCI, "MessageId");
        var card = one(bundle, OSCI, "ProcessCard");
        one(card, OSCI, "Creation");
        if (root.getElementsByTagNameNS(OSCI, "Reception").getLength() > 0) one(card, OSCI, "Reception");
        var target = fetch ? body : response;
        var refs = signature.getElementsByTagNameNS(DS, "Reference");
        var covered = new HashSet<String>();
        for (int i = 0; i < refs.getLength(); i++) {
            String uri = ((Element) refs.item(i)).getAttribute("URI");
            if (!uri.startsWith("#") || !ids.contains(uri.substring(1)) || !covered.add(uri.substring(1))) {
                throw new IOException("Ungültige OSCI-Signaturreferenz.");
            }
        }
        if (target.getAttribute("Id").isBlank() || !covered.contains(target.getAttribute("Id"))) {
            throw new IOException("Der Laufzettel ist nicht von der Signatur umfasst.");
        }
        return fetch;
    }
}
