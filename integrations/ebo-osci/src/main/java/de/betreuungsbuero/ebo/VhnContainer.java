package de.betreuungsbuero.ebo;

import de.osci.osci12.OSCIException;
import de.osci.osci12.messageparts.Attachment;
import de.osci.osci12.messageparts.Content;
import de.osci.osci12.messageparts.ContentContainer;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import javax.xml.XMLConstants;
import javax.xml.parsers.ParserConfigurationException;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamSource;
import javax.xml.validation.SchemaFactory;
import org.w3c.dom.Element;
import org.xml.sax.SAXException;

/** VHN 2 mit externer Signatur. Prüft Dateiaufbau und Zuordnung, niemals die Signatur oder Identität. */
public final class VhnContainer {
    private static final String ID = "vhn_coco";
    private static final String XML = "vhn.xml";
    private static final String SIGNATURE = "vhn.xml.p7s";
    static final int LIMIT = 1024 * 1024;

    private VhnContainer() {}

    /** Extern bereitgestellte Originalbytes. Der Aufrufer muss die Signatur separat prüfen. */
    public record UnverifiedVhn(byte[] xml, byte[] signature) {}

    /** Erwartet dieselben Dateien wie OsciProject.encrypt. Erzeugt keine Herkunftsnachweise. */
    public static ContentContainer create(Map<String, byte[]> project, byte[] xml, byte[] signature)
            throws IOException, OSCIException, NoSuchAlgorithmException, SAXException {
        checkSize(xml);
        checkSize(signature);
        xml = xml.clone();
        signature = signature.clone();
        checkDocuments(project, xml);
        var container = new ContentContainer();
        container.setRefID(ID);
        container.addContent(new Content(new Attachment(new ByteArrayInputStream(xml), XML)));
        container.addContent(new Content(new Attachment(new ByteArrayInputStream(signature), SIGNATURE)));
        return container;
    }

    /** Abgleich mit der Ausgabe von OsciProject.decrypt, ohne Änderungen an den signierten Bytes. */
    public static UnverifiedVhn read(ContentContainer container, Map<String, byte[]> project)
            throws IOException, OSCIException, NoSuchAlgorithmException, SAXException {
        var attachments = container.getAttachments();
        if (!ID.equals(container.getRefID()) || attachments == null || attachments.length != 2 ||
                container.getContents().length != 2) {
            throw new IOException("Unerwarteter Aufbau von vhn_coco.");
        }
        OsciProject.requireAttachmentsOnly(container);
        var files = new HashMap<String, byte[]>();
        for (var attachment : attachments) {
            String name = attachment.getRefID();
            if (attachment.isEncrypted() || (!XML.equals(name) && !SIGNATURE.equals(name)) || files.containsKey(name)) {
                throw new IOException("Unerwartete Anlage in vhn_coco.");
            }
            try (var stream = attachment.getStream()) {
                var bytes = stream.readNBytes(LIMIT + 1);
                checkSize(bytes);
                files.put(name, bytes);
            }
        }
        checkDocuments(project, files.get(XML));
        return new UnverifiedVhn(files.get(XML), files.get(SIGNATURE));
    }

    private static void checkSize(byte[] data) throws IOException {
        if (data == null || data.length == 0 || data.length > LIMIT) {
            throw new IOException("VHN-Datei fehlt, ist leer oder zu groß.");
        }
    }

    private static Element parse(byte[] xml) throws IOException, SAXException {
        var factory = SchemaFactory.newDefaultInstance();
        factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        factory.setProperty(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setProperty(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
        try (var xsd = VhnContainer.class.getResourceAsStream("vhn.xsd")) {
            if (xsd == null) throw new IOException("Lokales VHN-Schema fehlt.");
            var document = ProjectFiles.secureBuilder().parse(new ByteArrayInputStream(xml));
            var schema = factory.newSchema(new StreamSource(xsd));
            schema.newValidator().validate(new DOMSource(document));
            var root = document.getDocumentElement();
            if (!"2.0".equals(root.getAttribute("Version"))) throw new IOException("Unbekannte VHN-Version.");
            return root;
        } catch (ParserConfigurationException ex) {
            throw new IOException("Sichere XML-Verarbeitung ist nicht verfügbar.", ex);
        }
    }

    private static void checkDocuments(Map<String, byte[]> project, byte[] xml)
            throws IOException, NoSuchAlgorithmException, SAXException {
        var documents = parse(xml).getElementsByTagName("Dokument");
        if (documents.getLength() != project.size() || project.isEmpty() || project.size() > ProjectFiles.MAX_FILES ||
                !project.containsKey(ProjectFiles.XJUSTIZ)) {
            throw new IOException("Die Dateianzahl im VHN passt nicht zum Inhaltscontainer.");
        }
        String algorithm = ((Element) documents.item(0)).getAttribute("Algorithm");
        var digest = MessageDigest.getInstance(switch (algorithm) {
            case "SHA256" -> "SHA-256";
            case "SHA384" -> "SHA-384";
            case "SHA512" -> "SHA-512";
            default -> throw new IOException("Unbekannter VHN-Hashalgorithmus.");
        });
        // VHN 2 nennt keine Dateinamen. Identische Dateien müssen mehrfach gezählt werden.
        var counts = new HashMap<String, Integer>();
        for (var bytes : project.values()) {
            counts.merge(Base64.getEncoder().encodeToString(digest.digest(bytes)), 1, Integer::sum);
        }
        for (int i = 0; i < documents.getLength(); i++) {
            var document = (Element) documents.item(i);
            if (!algorithm.equals(document.getAttribute("Algorithm"))) {
                throw new IOException("Uneinheitliche Hashalgorithmen im VHN.");
            }
            String hash = document.getElementsByTagName("Hashwert").item(0).getTextContent().replaceAll("\\s", "");
            if (counts.merge(hash, -1, Integer::sum) < 0) {
                throw new IOException("Prüfsummen in vhn.xml und project_coco stimmen nicht überein.");
            }
        }
    }
}
