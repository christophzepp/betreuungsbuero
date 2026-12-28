package de.betreuungsbuero.ebo;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.util.Base64;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.StringJoiner;
import java.util.UUID;

/** Ausschließlich synthetische, verifizierte Testwerte. Keine Namen, Aktenzeichen oder Dateiinhalte. */
final class DemoReport {
    private DemoReport() {}

    static void write(Path path, OsciInspection.Report report, Map<String, byte[]> restored) throws Exception {
        Files.writeString(path, render(report, restored, null, null), StandardOpenOption.CREATE_NEW);
    }

    static String render(OsciInspection.Report report, Map<String, byte[]> restored, byte[] store, byte[] pickup)
            throws Exception {
        var receipt = report.receipt();
        var xjustiz = UUID.fromString(report.xjustizId().orElseThrow()).toString();
        require(report.xjustizId().orElseThrow().equals(xjustiz));
        require(receipt.messageId().matches("OSCI-DEMO-[0-9a-f-]{36}"));
        var sha = MessageDigest.getInstance("SHA-256");
        var hex = HexFormat.of();
        var files = new StringJoiner(",", "[", "]");
        for (var file : report.files()) {
            var bytes = restored.get(file.name());
            require(file.bytes() == bytes.length);
            files.add("{\"bytes\":" + bytes.length + ",\"sha256\":\"" + hex.formatHex(sha.digest(bytes)) + "\"}");
        }
        var certs = new LinkedHashMap<String, X509Certificate>();
        certs.put("originator", report.roles().originator());
        certs.put("author", report.roles().author());
        certs.put("addressee", report.roles().addressee());
        certs.put("reader", report.reader());
        certs.put("manager", report.manager());
        certs.put("vhnSigner", report.roles().vhnSigner());
        require(new HashSet<>(certs.values()).size() == 6);
        var roles = new StringJoiner(",", "{", "}");
        for (var entry : certs.entrySet()) {
            String digest = hex.formatHex(sha.digest(entry.getValue().getEncoded()));
            roles.add("\"" + entry.getKey() + "\":\"" + digest + "\"");
        }
        String evidence = "";
        if (store != null || pickup != null) {
            var encode = Base64.getEncoder();
            evidence = """
                ,"evidence":{"store":"%s","pickup":"%s","manager":"%s","storeSha256":"%s","pickupSha256":"%s"}""".formatted(
                encode.encodeToString(store), encode.encodeToString(pickup), encode.encodeToString(report.manager().getEncoded()),
                hex.formatHex(sha.digest(store)), hex.formatHex(sha.digest(pickup)));
        }
        return """
            {
              "demo":true,"sent":false,
              "messageId":"%s","xjustizId":"%s",
              "creation":"%s","reception":"%s",
              "files":%s,
              "roles":%s%s
            }
            """.formatted(receipt.messageId(), xjustiz, receipt.creation(), receipt.reception().orElseThrow(), files, roles, evidence);
    }

    private static void require(boolean valid) {
        if (!valid) throw new IllegalStateException("Ungültiges Testprotokoll.");
    }
}
