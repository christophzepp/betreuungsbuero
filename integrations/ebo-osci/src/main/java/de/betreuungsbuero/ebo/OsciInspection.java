package de.betreuungsbuero.ebo;

import de.osci.osci12.OSCIException;
import de.osci.osci12.extinterfaces.crypto.Decrypter;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.GeneralSecurityException;
import java.security.cert.X509Certificate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import javax.xml.parsers.ParserConfigurationException;
import org.w3c.dom.Element;
import org.xml.sax.SAXException;

/** Technische Teilangaben für einen späteren Prüfvermerk. Keine Aussage über SAFE oder Schriftform. */
public final class OsciInspection {
    private static final String NS = "http://www.xjustiz.de";

    public record FileInfo(String name, int bytes) {}
    public record Report(OsciReceipt.Verified receipt, X509Certificate manager, OsciDelivery.Pins roles,
                         X509Certificate reader, Optional<String> xjustizId, Optional<String> senderReference,
                         Optional<String> recipientReference, List<FileInfo> files) {}
    public record DocumentReport(Report order, List<DocumentSignatures.Verified> signatures) {}

    private OsciInspection() {}

    /** Nur gemeinsam geprüfte Ursprungsnachricht und zu dieser OSCI-ID gehörige Managerantwort auswerten. */
    public static Report check(InputStream order, OsciDelivery.Pins pins, Decrypter reader,
                               byte[] response, X509Certificate manager)
            throws IOException, GeneralSecurityException, OSCIException, SAXException {
        return analyze(OsciDelivery.open(order, pins, reader), response, manager);
    }

    /** Prüft die abgesetzten CMS-Signaturen am selben entschlüsselten Auftrag wie den Laufzettel. */
    public static DocumentReport checkWithDocumentSignatures(InputStream order, OsciDelivery.Pins pins,
            Decrypter reader, byte[] response, X509Certificate manager, Map<String, X509Certificate> documentSigners)
            throws IOException, GeneralSecurityException, OSCIException, SAXException {
        var delivery = OsciDelivery.open(order, pins, reader);
        var report = analyze(delivery, response, manager);
        return new DocumentReport(report, DocumentSignatures.verifyChecked(delivery.documents(), documentSigners));
    }

    static Report analyze(OsciDelivery.Checked delivery, byte[] response, X509Certificate manager)
            throws IOException, GeneralSecurityException, OSCIException, SAXException {
        var receipt = OsciReceipt.verify(response, manager, delivery.messageId());
        var files = delivery.documents();
        var list = files.keySet().stream().sorted().map(name -> new FileInfo(name, files.get(name).length)).toList();
        Element root;
        try {
            root = ProjectFiles.secureBuilder().parse(new ByteArrayInputStream(files.get(ProjectFiles.XJUSTIZ)))
                .getDocumentElement();
        } catch (ParserConfigurationException ex) {
            throw new IOException("Sicherer XML-Parser fehlt.", ex);
        }
        var header = single(root, "nachrichtenkopf");
        var sender = single(header, "absender");
        var recipient = single(header, "empfaenger");
        return new Report(receipt, manager, delivery.certificates(), delivery.reader(), text(sender, "eigeneNachrichtenID"),
            text(sender, "aktenzeichen"), text(recipient, "aktenzeichen.freitext"), list);
    }

    private static Element single(Element parent, String localName) throws IOException {
        if (parent == null) return null;
        var nodes = parent.getElementsByTagNameNS(NS, localName);
        if (nodes.getLength() > 1) throw new IOException("Mehrdeutige XJustiz-Angabe: " + localName);
        return (Element) nodes.item(0);
    }

    private static Optional<String> text(Element parent, String name) throws IOException {
        return Optional.ofNullable(single(parent, name)).map(Element::getTextContent).map(String::strip)
            .filter(value -> !value.isEmpty());
    }
}
