import java.io.IOException;
import java.net.JarURLConnection;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

public final class Fixture {
    public static void main(String[] args) {
        try {
            var resource = Fixture.class.getResource("/fixture-library.txt");
            if (resource == null || !(resource.openConnection() instanceof JarURLConnection jar)
                    || !Path.of(jar.getJarFileURL().toURI()).equals(Path.of("/opt/vibilia/lib/fixture-lib.jar"))) {
                throw new IOException("Bibliothek fehlt im Manifest-Class-Path");
            }
            try (var input = resource.openStream()) {
                if (!new String(input.readAllBytes(), StandardCharsets.UTF_8).equals("fixture-library")) {
                    throw new IOException("Unerwartete Bibliotheksressource");
                }
            }

            var config = Path.of("/opt/vibilia/config/test.txt");
            var value = Files.readString(config);
            if (!value.equals("vibilia-offline-test") && !value.equals("vibilia-offline-test\n")) {
                throw new IOException("Unerwarteter Testwert");
            }
            if (Files.isWritable(config.getParent()) || Files.isWritable(config)) {
                throw new IOException("Konfiguration ist beschreibbar");
            }
            var probe = Files.createTempFile(Path.of("/var/lib/vibilia"), ".fixture-", ".tmp");
            try {
                Files.writeString(probe, "ok");
            } finally {
                Files.delete(probe);
            }

            try (var server = new ServerSocket(18443, 1)) {
                server.setSoTimeout(120_000);
                System.out.println("FIXTURE_READY 18443");
                try (var client = server.accept()) {
                    client.setSoTimeout(10_000);
                    if (client.getInputStream().read() != -1) {
                        throw new IOException("Unerwartete TCP-Nutzdaten");
                    }
                }
            }
            System.out.println("FIXTURE_OK");
        } catch (Exception failure) {
            System.err.println("FIXTURE_ERROR " + failure);
            System.exit(1);
        }
    }
}
