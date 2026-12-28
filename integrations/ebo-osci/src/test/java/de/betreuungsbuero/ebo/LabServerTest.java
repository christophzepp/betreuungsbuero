package de.betreuungsbuero.ebo;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.Socket;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.io.TempDir;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.*;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class LabServerTest {
    private static final String ZIP = "application/zip";
    private static final String POST = "/roundtrip";
    private static final String ID = "09c20236-b364-4507-b49f-a7185c80f5b5";
    private static final String REF = "53df7774-4490-4b24-8c0c-2d128293de54";
    private final String secret = UUID.randomUUID().toString();
    private LabServer server;
    private byte[] example;

    @BeforeAll
    void start(@TempDir Path temp) throws Exception {
        var path = Files.writeString(temp.resolve("token"), secret + "\n");
        server = new LabServer("127.0.0.1", 0, path);
        example = zip(ProbePackage.read(Path.of("src/test/resources/probe")), false);
    }

    @AfterAll
    void stop() { if (server != null) server.close(); }

    private static byte[] zip(Map<String, byte[]> files, boolean compress) throws IOException {
        var result = new ByteArrayOutputStream();
        try (var output = new ZipOutputStream(result)) {
            for (var entry : files.entrySet()) {
                var item = new ZipEntry(entry.getKey());
                var data = entry.getValue();
                if (!compress) {
                    var crc = new CRC32();
                    crc.update(data);
                    item.setMethod(ZipEntry.STORED);
                    item.setCrc(crc.getValue());
                    item.setSize(data.length);
                }
                output.putNextEntry(item);
                output.write(data);
                output.closeEntry();
            }
        }
        return result.toByteArray();
    }

    private String request(String path, byte[] body, String token, String type, int status) throws IOException {
        var uri = URI.create("http://127.0.0.1:" + server.port() + path);
        var conn = (HttpURLConnection) uri.toURL().openConnection(Proxy.NO_PROXY);
        conn.setConnectTimeout(2000);
        conn.setReadTimeout(15000);
        conn.setInstanceFollowRedirects(false);
        try {
            if (token != null) conn.setRequestProperty("Authorization", "Bearer " + token);
            if (body != null) {
                conn.setRequestProperty("Content-Type", type);
                conn.setDoOutput(true);
                try (var out = conn.getOutputStream()) { out.write(body); }
            }
            assertEquals(status, conn.getResponseCode());
            assertEquals("no-store", conn.getHeaderField("Cache-Control"));
            var stream = status == 200 ? conn.getInputStream() : conn.getErrorStream();
            var value = new String(stream.readAllBytes(), UTF_8);
            assertTrue(value.contains("\"demo\":true"));
            assertTrue(value.contains("\"sent\":false"));
            assertFalse(value.contains(secret));
            if (status != 200) assertFalse(value.contains("evidence"));
            return value;
        } finally {
            conn.disconnect();
        }
    }

    private static String field(String json, String key) {
        var pattern = Pattern.compile("\"" + key + "\":\"([^\"]+)\"");
        var found = pattern.matcher(json);
        assertTrue(found.find(), key);
        return found.group(1);
    }

    @Test
    void returnsTwoVerifiableReceiptsForTheSameLabId() throws Exception {
        var json = request(POST, example, secret, ZIP, 200);
        assertFalse(json.contains("Antrag.pdf"));
        assertFalse(json.contains("Testbüro"));
        assertFalse(json.contains("2026/52"));
        var id = field(json, "messageId");
        assertTrue(id.startsWith("OSCI-DEMO-"));
        assertEquals("a6b8cc76-923d-41e2-a99b-0bd6dc586876", field(json, "xjustizId"));
        String evidence = json.substring(json.indexOf("\"evidence\""));
        var decode = Base64.getDecoder();
        byte[] der = decode.decode(field(evidence, "manager"));
        var cert = (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(der));
        assertEquals(field(json, "manager"), HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(der)));
        var store = OsciReceipt.verify(decode.decode(field(evidence, "store")), cert, id);
        var pickup = OsciReceipt.verify(decode.decode(field(evidence, "pickup")), cert, id);
        assertTrue(store.reception().isEmpty());
        assertEquals(store.creation(), pickup.creation());
        assertEquals(field(json, "creation"), pickup.creation().toString());
        assertEquals(field(json, "reception"), pickup.reception().orElseThrow().toString());
        var next = request(POST, example, secret, ZIP, 200);
        assertNotEquals(id, field(next, "messageId"));
        assertEquals(field(json, "xjustizId"), field(next, "xjustizId"));
    }

    @Test
    void onlyExpectedEndpointsAndAuthenticatedZip() throws Exception {
        assertTrue(request("/health", null, null, null, 200).contains("\"ok\":true"));
        request("/health/extra", null, null, null, 404);
        request("/health", example, secret, ZIP, 405);
        request(POST, null, secret, null, 405);
        request(POST, example, null, ZIP, 401);
        request(POST, example, UUID.randomUUID().toString(), ZIP, 401);
        request(POST, example, secret, "application/octet-stream", 415);
        request(POST, new byte[0], secret, ZIP, 400);
    }

    @Test
    void rejectsTamperedTruncatedCompressedAndUnexpectedInput() throws Exception {
        var central = example.clone();
        central[central.length - 23] ^= 1;
        var crc = example.clone();
        crc[14] ^= 1;
        var entry = example.clone();
        entry[30] = '/';
        var missing = zip(Map.of("A.pdf", new byte[1]), false);
        var compressed = zip(ProbePackage.read(Path.of("src/test/resources/probe")), true);
        for (byte[] bytes : List.of(central, crc, entry, missing, compressed,
                Arrays.copyOf(example, example.length - 1), Arrays.copyOf(example, example.length + 1))) {
            request(POST, bytes, secret, ZIP, 422);
        }
    }

    @Test
    void rejectsBadSecrets(@TempDir Path temp) throws Exception {
        var file = temp.resolve("private");
        assertThrows(IOException.class, () -> LabServer.token(file));
        assertThrows(IOException.class, () -> LabServer.token(Path.of("relative")));
        for (var bad : List.of("", "x".repeat(31), "x".repeat(257), secret + "\n\n", secret + " ?", secret + "\t")) {
            Files.writeString(file, bad);
            assertThrows(IOException.class, () -> LabServer.token(file));
        }
    }

    private static byte[] eeb(String content, String reference) throws IOException {
        var xml = """
            <nachricht.eeb.zuruecklaufend.2200007 xmlns="http://www.xjustiz.de">
              <nachrichtenkopf>
                <absender><eigeneNachrichtenID>%s</eigeneNachrichtenID></absender>
                <empfaenger><fremdeNachrichtenID>%s</fremdeNachrichtenID></empfaenger>
              </nachrichtenkopf>
              <fachdaten>%s</fachdaten>
            </nachricht.eeb.zuruecklaufend.2200007>
            """.formatted(ID, reference, content);
        return zip(Map.of(ProjectFiles.XJUSTIZ, xml.getBytes(UTF_8)), false);
    }

    @Test
    void acceptsBothEebVariantsAndRejectsBadReferencesAndChoices() throws Exception {
        var yes = "<empfangsbestaetigung>2026-12-27</empfangsbestaetigung>";
        var no = "<stoerungsmeldung><stoerungsID><code xmlns=\"\">2</code></stoerungsID></stoerungsmeldung>";
        assertEquals(ID, field(request(POST, eeb(yes, REF), secret, ZIP, 200), "xjustizId"));
        assertEquals(ID, field(request(POST, eeb(no, REF), secret, ZIP, 200), "xjustizId"));
        request(POST, eeb(yes, ID), secret, ZIP, 422);
        request(POST, eeb(yes, "Test"), secret, ZIP, 422);
        request(POST, eeb(yes + no, REF), secret, ZIP, 422);
        request(POST, eeb(yes.replace("-27", "-32"), REF), secret, ZIP, 422);
        request(POST, eeb(no.replace(">2<", ">7<"), REF), secret, ZIP, 422);
        request(POST, eeb("<dateiname>A.pdf</dateiname>" + yes, REF), secret, ZIP, 422);
    }

    private String header(String length) {
        return "POST /roundtrip HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n" +
            "Authorization: Bearer " + secret + "\r\nContent-Type: application/zip\r\n" + length + "\r\n\r\n";
    }

    @Test
    void refusesUnknownOrExcessiveLengthsBeforeReadingZip() throws Exception {
        for (var length : List.of("Transfer-Encoding: chunked", "Content-Length: 201000001")) {
            try (var socket = new Socket("127.0.0.1", server.port())) {
                socket.setSoTimeout(3000);
                socket.getOutputStream().write(header(length).getBytes(UTF_8));
                socket.shutdownOutput();
                var reply = new String(socket.getInputStream().readAllBytes(), UTF_8);
                assertTrue(reply.startsWith("HTTP/1.1 " + (length.startsWith("Transfer") ? 411 : 413)));
            }
        }
    }

    @Test
    void oneRoundTripAtATimeWhileHealthRemainsAvailable() throws Exception {
        try (var socket = new Socket("127.0.0.1", server.port())) {
            socket.setSoTimeout(5000);
            var output = socket.getOutputStream();
            output.write(header("Content-Length: " + example.length).getBytes(UTF_8));
            output.write(example, 0, 4);
            output.flush();
            // Der erste Auftrag wartet auf weitere Nutzdaten. Im zweiten Slot bleibt die Statusabfrage frei.
            request("/health", null, null, null, 200);
            request(POST, example, secret, ZIP, 503);
            output.write(example, 4, example.length - 4);
            socket.shutdownOutput();
            assertTrue(new String(socket.getInputStream().readAllBytes(), UTF_8).startsWith("HTTP/1.1 200"));
        }
    }
}
