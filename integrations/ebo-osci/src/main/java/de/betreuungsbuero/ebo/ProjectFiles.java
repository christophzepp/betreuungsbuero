package de.betreuungsbuero.ebo;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.xml.sax.SAXException;
import org.xml.sax.helpers.DefaultHandler;

import static java.text.Normalizer.Form.NFC;

/** Dasselbe begrenzte Dateiprofil beim Packen und Entpacken anwenden. */
final class ProjectFiles {
    static final int MAX_FILES = 1_000;
    static final int MAX_BYTES = 200_000_000;
    static final int MAX_XML_BYTES = 8 * 1024 * 1024;
    static final String XJUSTIZ = "xjustiz_nachricht.xml";
    private static final String NS = "http://www.xjustiz.de";
    private static final String BASE = "nachricht.gds.basisnachricht.0005006";
    private static final String TYPE = "nachricht.gds.uebermittlungSchriftgutobjekte.0005005";
    private static final String EEB = "nachricht.eeb.zuruecklaufend.2200007";

    private final Map<String, byte[]> files = new LinkedHashMap<>();
    private final Set<String> names = new HashSet<>();
    private int remaining = MAX_BYTES;

    static Map<String, byte[]> checkedCopy(Map<String, byte[]> documents) throws IOException, SAXException {
        var files = new ProjectFiles();
        for (var entry : documents.entrySet()) {
            files.add(entry.getKey(), new ByteArrayInputStream(entry.getValue()));
        }
        return files.finish();
    }

    void add(String filename, InputStream stream) throws IOException {
        add(filename, stream, -1);
    }

    /** Ein einzelner STORED-Eintrag hat eine fest vorgegebene Größe. Keine weitere Kopie anlegen. */
    byte[] add(String filename, InputStream stream, int size) throws IOException {
        String name = Normalizer.normalize(filename, NFC);
        boolean xml = name.equals(XJUSTIZ);
        if (files.size() >= MAX_FILES || names.contains(name.toLowerCase(Locale.ROOT)) || name.length() > 90 ||
            (!xml && !name.matches("[a-zA-Z0-9ÄÖÜäöüß_-]+\\.(?i:pdf|tiff?)(?:\\.(?i:p7s|pkcs7))?"))) {
            throw new IOException("Unzulässige Datei im eBO-Paket.");
        }
        int limit = xml ? Math.min(remaining, MAX_XML_BYTES) : remaining;
        if (size > limit || size < -1) throw new IOException("Unzulässige Dateigröße.");
        byte[] data = size < 0 ? stream.readNBytes(limit + 1) : new byte[size];
        if (size >= 0 && stream.readNBytes(data, 0, size) != size) throw new IOException("Unvollständige Datei.");
        if (data.length == 0 || data.length > limit) {
            throw new IOException("Datei leer oder zu groß.");
        }
        names.add(name.toLowerCase(Locale.ROOT));
        files.put(name, data);
        remaining -= data.length;
        return data;
    }

    Map<String, byte[]> finish() throws IOException, SAXException {
        if (!files.containsKey(XJUSTIZ) ||
            !files.keySet().equals(references(files.get(XJUSTIZ)))) {
            throw new IOException("Unvollständiges Paket oder abweichende Dateiliste im XML.");
        }
        return Map.copyOf(files);
    }

    private static Set<String> references(byte[] xml) throws IOException, SAXException {
        DocumentBuilder builder;
        try {
            builder = secureBuilder();
        } catch (ParserConfigurationException ex) {
            throw new IOException("Sichere XML-Verarbeitung ist nicht verfügbar.", ex);
        }
        var root = builder.parse(new ByteArrayInputStream(xml)).getDocumentElement();
        boolean eeb = EEB.equals(root.getLocalName());
        boolean base = BASE.equals(root.getLocalName()) || eeb;
        if (!NS.equals(root.getNamespaceURI()) || (!TYPE.equals(root.getLocalName()) && !base)) {
            throw new IOException("Erwartet wird XJustiz 0005005, 0005006 oder 2200007.");
        }
        if (eeb) checkEeb(root);
        var files = new HashSet<String>();
        files.add(XJUSTIZ);
        var names = root.getElementsByTagNameNS(NS, "dateiname");
        if (base != (names.getLength() == 0) || (base && root.getElementsByTagNameNS(NS, "dokument").getLength() > 0)) {
            throw new IOException("Anlagen passen nicht zum XJustiz-Nachrichtentyp.");
        }
        for (int i = 0; i < names.getLength(); i++) {
            var name = Normalizer.normalize(names.item(i).getTextContent(), NFC);
            if (!files.add(name)) throw new IOException("Doppelte Dateireferenz im Paket.");
            if (name.matches("(?i).+\\.(p7s|pkcs7)")) {
                requireSignatureLink((Element) names.item(i).getParentNode(), name.substring(0, name.lastIndexOf('.')));
            }
        }
        return files;
    }

    private static void checkEeb(Element root) throws IOException {
        var sender = root.getElementsByTagNameNS(NS, "absender");
        var recipient = root.getElementsByTagNameNS(NS, "empfaenger");
        var header = root.getElementsByTagNameNS(NS, "nachrichtenkopf");
        var data = root.getElementsByTagNameNS(NS, "fachdaten");
        if (header.getLength() != 1 || header.item(0).getParentNode() != root || recipient.getLength() != 1 ||
            sender.getLength() != 1 || sender.item(0).getParentNode() != header.item(0) ||
            recipient.item(0).getParentNode() != header.item(0) || data.getLength() != 1 ||
            data.item(0).getParentNode() != root || root.getElementsByTagNameNS(NS, "grunddaten").getLength() != 0 ||
            root.getElementsByTagNameNS(NS, "schriftgutobjekte").getLength() != 0 ||
            root.getElementsByTagNameNS(NS, "fremdeNachrichtenID").getLength() != 1 ||
            root.getElementsByTagNameNS(NS, "eigeneNachrichtenID").getLength() != 1) {
            throw new IOException("Unzulässiger Aufbau des eEB.");
        }
        String own = value((Element) sender.item(0), NS, "eigeneNachrichtenID");
        String ref = value((Element) recipient.item(0), NS, "fremdeNachrichtenID");
        String uuid = "(?i)[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}";
        if (!own.matches(uuid) || !ref.matches(uuid) || own.equalsIgnoreCase(ref)) {
            throw new IOException("Unzulässiger Bezug des eEB.");
        }
        var choice = (Element) data.item(0);
        var date = choice.getElementsByTagNameNS(NS, "empfangsbestaetigung");
        var issue = choice.getElementsByTagNameNS(NS, "stoerungsmeldung");
        if (date.getLength() + issue.getLength() != 1) throw new IOException("Mehrdeutige eEB-Antwort.");
        if (date.getLength() == 1) {
            String day = value(choice, NS, "empfangsbestaetigung");
            try {
                if (day.startsWith("0000")) throw new IOException("Unzulässiges eEB-Jahr.");
                LocalDate.parse(day);
            } catch (DateTimeParseException invalid) {
                throw new IOException("Unzulässiges eEB-Datum.", invalid);
            }
        } else {
            var codes = ((Element) issue.item(0)).getElementsByTagNameNS(NS, "stoerungsID");
            if (issue.item(0).getParentNode() != choice || codes.getLength() != 1 ||
                codes.item(0).getParentNode() != issue.item(0) ||
                !value((Element) codes.item(0), "*", "code").matches("[123]")) {
                throw new IOException("Unzulässiger eEB-Störungsgrund.");
            }
        }
    }

    private static void requireSignatureLink(Element signature, String original) throws IOException {
        if (!NS.equals(signature.getNamespaceURI()) || !"datei".equals(signature.getLocalName()) ||
                !"003".equals(component(signature)) || !original.equals(value(signature, NS, "dateiname.bezugsdatei"))) {
            throw new IOException("Ungültige Referenz der abgesetzten Signatur.");
        }
        for (Node node = signature.getParentNode().getFirstChild(); node != null; node = node.getNextSibling()) {
            if (node instanceof Element file && NS.equals(file.getNamespaceURI()) && "datei".equals(file.getLocalName()) &&
                    original.equals(value(file, NS, "dateiname")) && "001".equals(component(file))) return;
        }
        throw new IOException("Die Bezugsdatei der Signatur fehlt im selben Dokument.");
    }

    private static String component(Element file) throws IOException {
        var parts = file.getElementsByTagNameNS(NS, "bestandteil");
        if (parts.getLength() != 1 || parts.item(0).getParentNode() != file) {
            throw new IOException("Uneindeutiger XJustiz-Bestandteil.");
        }
        return value((Element) parts.item(0), "*", "code");
    }

    private static String value(Element file, String namespace, String name) throws IOException {
        var values = file.getElementsByTagNameNS(namespace, name);
        if (values.getLength() != 1 || values.item(0).getParentNode() != file) {
            throw new IOException("Fehlende oder uneindeutige XJustiz-Dateiangabe.");
        }
        return Normalizer.normalize(values.item(0).getTextContent(), NFC);
    }

    static DocumentBuilder secureBuilder() throws ParserConfigurationException {
        var parser = DocumentBuilderFactory.newDefaultNSInstance();
        parser.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        parser.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        parser.setAttribute("jdk.xml.maxElementDepth", "128");
        parser.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        parser.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
        var builder = parser.newDocumentBuilder();
        builder.setErrorHandler(new DefaultHandler());
        return builder;
    }
}
