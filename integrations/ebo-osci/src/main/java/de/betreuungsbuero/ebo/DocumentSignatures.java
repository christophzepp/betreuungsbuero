package de.betreuungsbuero.ebo;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import org.xml.sax.SAXException;

/** Separate technische Prüfung der abgesetzten Signaturen im XJustiz-Paket. Keine Aussage über eine qES. */
public final class DocumentSignatures {
    private static final int MAX_SIGNATURE_BYTES = 1024 * 1024;
    private DocumentSignatures() {}

    public record Verified(String document, String signature, String sha256, X509Certificate signer) {}

    /** Pin je Signaturdatei aus unabhängiger Quelle. Eine leere Ergebnisliste belegt keine Signatur. */
    public static List<Verified> verify(Map<String, byte[]> documents, Map<String, X509Certificate> pinsBySignatureName)
            throws IOException, GeneralSecurityException, SAXException {
        return verifyChecked(ProjectFiles.checkedCopy(documents), pinsBySignatureName);
    }

    /** Ausschließlich für Daten aus ProjectFiles.finish() einschließlich überprüfter Bezugsdateien. */
    static List<Verified> verifyChecked(Map<String, byte[]> files, Map<String, X509Certificate> pinsBySignatureName)
            throws IOException, GeneralSecurityException {
        if (pinsBySignatureName == null) throw new GeneralSecurityException("Signiererzuordnung fehlt.");
        var names = files.keySet().stream().filter(n -> n.matches("(?i).+\\.(p7s|pkcs7)")).sorted().toList();
        var pins = new HashMap<>(pinsBySignatureName);
        if (names.size() != pins.size()) {
            throw new GeneralSecurityException("Anzahl der Dokumentensignaturen weicht von der Vorgabe ab.");
        }
        var results = new ArrayList<Verified>();
        for (var name : names) {
            var pin = pins.get(name);
            if (pin == null) throw new GeneralSecurityException("Zertifikat für Dokumentensignatur fehlt.");
            var signature = files.get(name);
            if (signature.length > MAX_SIGNATURE_BYTES) throw new IOException("Dokumentensignatur zu groß.");
            var original = name.substring(0, name.lastIndexOf('.'));
            var digest = DetachedCms.verify(files.get(original), signature, pin);
            results.add(new Verified(original, name, HexFormat.of().formatHex(digest), pin));
        }
        return List.copyOf(results);
    }
}
