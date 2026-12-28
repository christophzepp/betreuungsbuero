package de.betreuungsbuero.ebo;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Arrays;
import java.util.Map;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.util.HexFormat;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import org.xml.sax.SAXException;

import static java.nio.charset.StandardCharsets.US_ASCII;
import static java.nio.charset.StandardCharsets.UTF_8;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

/** Isolierter LAB-Dienst. Keine konfigurierbare Gegenstelle, kein Import von Schlüsseln oder Identitäten. */
public final class LabServer implements AutoCloseable {
    private static final String HEALTH = "{\"ok\":true,\"demo\":true,\"sent\":false}";
    private final HttpServer server;
    private final byte[] expected;
    private final Semaphore permit = new Semaphore(1);
    private LabRoundTrip dialog;

    LabServer(String address, int port, Path secret) throws Exception {
        if (!"127.0.0.1".equals(address) && !"0.0.0.0".equals(address)) throw new IOException("Unzulässige Bindung.");
        expected = token(secret);
        dialog = LabRoundTrip.create();
        server = HttpServer.create(new InetSocketAddress(address, port), 8);
        server.createContext("/", this::handle);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.start();
    }

    int port() { return server.getAddress().getPort(); }

    @Override public void close() {
        server.stop(1);
        Arrays.fill(expected, (byte) 0);
    }

    static byte[] token(Path secret) throws IOException {
        if (!secret.isAbsolute() || !Files.isRegularFile(secret, NOFOLLOW_LINKS)) throw new IOException("Token-Datei fehlt.");
        try (var input = Files.newInputStream(secret, NOFOLLOW_LINKS)) {
            var value = new String(input.readNBytes(261), US_ASCII).replaceFirst("\\r?\\n\\z", "");
            if (!value.matches("[A-Za-z0-9._~+/-]{32,256}={0,2}")) {
                throw new IOException("Ungültiges Token.");
            }
            return ("Bearer " + value).getBytes(US_ASCII);
        }
    }

    private static String header(HttpExchange exchange, String name) {
        var values = exchange.getRequestHeaders().get(name);
        return values != null && values.size() == 1 ? values.getFirst() : "";
    }

    private void handle(HttpExchange exchange) throws IOException {
        try (exchange) {
            var target = exchange.getRequestURI().toASCIIString();
            var method = exchange.getRequestMethod();
            if ("/health".equals(target)) {
                if ("GET".equals(method)) send(exchange, 200, HEALTH);
                else error(exchange, 405, "method");
                return;
            }
            if (!"/roundtrip".equals(target)) {
                error(exchange, 404, "path");
                return;
            }
            if (!"POST".equals(method)) {
                error(exchange, 405, "method");
                return;
            }
            if (!MessageDigest.isEqual(expected, header(exchange, "Authorization").getBytes(US_ASCII))) {
                exchange.getResponseHeaders().set("WWW-Authenticate", "Bearer");
                error(exchange, 401, "unauthorized");
                return;
            }
            var headers = exchange.getRequestHeaders();
            if (!"application/zip".equalsIgnoreCase(header(exchange, "Content-Type")) ||
                headers.containsKey("Content-Encoding")) {
                error(exchange, 415, "media_type");
                return;
            }
            var length = header(exchange, "Content-Length");
            if (length.isEmpty() || headers.containsKey("Transfer-Encoding")) {
                error(exchange, 411, "length_required");
                return;
            }
            if (!length.matches("[1-9][0-9]*")) {
                error(exchange, 400, "length");
                return;
            }
            if (length.length() > 9 || Integer.parseInt(length) > LabPackage.MAX_ZIP_BYTES) {
                error(exchange, 413, "too_large");
                return;
            }
            if (!permit.tryAcquire()) {
                exchange.getResponseHeaders().set("Retry-After", "2");
                error(exchange, 503, "busy");
                return;
            }
            try {
                Map<String, byte[]> files;
                try {
                    files = LabPackage.read(exchange.getRequestBody(), Integer.parseInt(length));
                } catch (IOException | SAXException | IllegalArgumentException invalid) {
                    error(exchange, 422, "invalid_package");
                    return;
                }
                String result;
                try {
                    // Erste Identität wurde als erste erzeugt. Vor Ablauf alle Rollen gemeinsam erneuern.
                    var expiry = dialog.originator().sign().getCertificate().getNotAfter().toInstant();
                    if (expiry.isBefore(Instant.now().plusSeconds(600))) dialog = LabRoundTrip.create();
                    result = dialog.run(files).json();
                    // Der Büroserver bindet die komplette Antwort an diese Anforderung.
                    // Standalone-Tests ohne Nonce verwenden nur die OSCI-Prüfung.
                    var nonce = header(exchange, "X-Ebo-Nonce");
                    if (nonce.matches("[0-9a-f]{64}")) {
                        var mac = Mac.getInstance("HmacSHA256");
                        mac.init(new SecretKeySpec(expected, "HmacSHA256"));
                        mac.update((nonce + "\n").getBytes(US_ASCII));
                        exchange.getResponseHeaders().set("X-Ebo-Mac",
                            HexFormat.of().formatHex(mac.doFinal(result.getBytes(UTF_8))));
                    }
                } catch (Exception failed) {
                    error(exchange, 500, "verification_failed");
                    return;
                }
                send(exchange, 200, result);
            } finally {
                permit.release();
            }
        }
    }

    private static void error(HttpExchange exchange, int status, String code) throws IOException {
        send(exchange, status, "{\"demo\":true,\"sent\":false,\"error\":\"" + code + "\"}");
    }

    private static void send(HttpExchange exchange, int status, String body) throws IOException {
        var bytes = body.getBytes(UTF_8);
        var headers = exchange.getResponseHeaders();
        headers.set("Content-Type", "application/json; charset=utf-8");
        headers.set("Cache-Control", "no-store");
        headers.set("Connection", "close");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
    }

    private static void healthcheck(int port) throws IOException {
        var uri = URI.create("http://127.0.0.1:" + port + "/health");
        var conn = (HttpURLConnection) uri.toURL().openConnection(Proxy.NO_PROXY);
        conn.setConnectTimeout(2000);
        conn.setReadTimeout(2000);
        conn.setInstanceFollowRedirects(false);
        try {
            if (conn.getResponseCode() != 200 ||
                !HEALTH.equals(new String(conn.getInputStream().readNBytes(256), UTF_8))) {
                throw new IOException("LAB nicht bereit.");
            }
        } finally {
            conn.disconnect();
        }
    }

    public static void main(String[] args) {
        try {
            var env = System.getenv();
            int port = Integer.parseInt(env.getOrDefault("EBO_LAB_PORT", "8091"));
            if (port < 1024 || port > 65535) throw new IOException("Unzulässiger Port.");
            if (args.length == 1 && "healthcheck".equals(args[0])) {
                healthcheck(port);
                return;
            }
            if (args.length != 0) throw new IOException("Keine Argumente erwartet.");
            System.setProperty("jdk.httpserver.maxConnections", "16");
            System.setProperty("sun.net.httpserver.maxReqHeaders", "32");
            System.setProperty("sun.net.httpserver.maxReqHeaderSize", "8192");
            System.setProperty("sun.net.httpserver.maxReqTime", "120");
            System.setProperty("sun.net.httpserver.maxRspTime", "180");
            System.setProperty("sun.net.httpserver.idleInterval", "10");
            var server = new LabServer(env.getOrDefault("EBO_LAB_BIND", "127.0.0.1"), port,
                Path.of(env.getOrDefault("EBO_LAB_TOKEN_FILE", "")));
            Runtime.getRuntime().addShutdownHook(new Thread(server::close));
            System.out.println("OSCI-LAB bereit. Nur synthetische Tests, kein Versand.");
        } catch (Exception failed) {
            System.err.println("OSCI-LAB nicht bereit.");
            System.exit(1);
        }
    }
}
