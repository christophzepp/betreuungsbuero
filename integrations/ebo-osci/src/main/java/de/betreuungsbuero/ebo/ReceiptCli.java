package de.betreuungsbuero.ebo;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;

/** Rein lokale Prüfung von OSCI-Archiven, ohne Schlüssel oder Netzwerk. */
public final class ReceiptCli {
    private ReceiptCli() {}

    private static byte[] read(String file, int maximum) throws IOException {
        Path path = Path.of(file);
        if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) throw new IOException();
        try (var input = Files.newInputStream(path, LinkOption.NOFOLLOW_LINKS)) {
            byte[] data = input.readNBytes(maximum + 1);
            if (data.length > maximum) throw new IOException();
            return data;
        }
    }

    static String check(String[] args) throws Exception {
        if (args.length != 3 || !args[2].matches("[a-zA-Z0-9._:/+@=-]{1,512}")) {
            throw new IOException("Erwartet werden Antwortdatei, Managerzertifikat und OSCI-MessageId.");
        }
        var certs = CertificateFactory.getInstance("X.509")
            .generateCertificates(new ByteArrayInputStream(read(args[1], 64 * 1024)));
        if (certs.size() != 1) throw new IOException("Genau ein Managerzertifikat erforderlich.");
        var receipt = OsciReceipt.verify(read(args[0], OsciReceipt.MAX_BYTES), (X509Certificate) certs.iterator().next(), args[2]);
        return "{\"messageId\":\"" + receipt.messageId() + "\",\"creation\":\"" + receipt.creation()
            + "\",\"reception\":" + receipt.reception().map(time -> "\"" + time + "\"").orElse("null") + "}";
    }

    public static void main(String[] args) {
        try {
            System.out.println(check(args));
        } catch (Exception ex) {
            System.err.println("Prüfung fehlgeschlagen. Erwartet werden OSCI-Antwort, Managerzertifikat, MessageId.");
            System.exit(1);
        }
    }
}
