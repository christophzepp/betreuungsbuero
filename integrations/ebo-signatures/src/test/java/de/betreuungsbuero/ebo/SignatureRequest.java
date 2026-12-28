package de.betreuungsbuero.ebo;

import com.fasterxml.jackson.databind.JsonNode;
import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpContext;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpPrincipal;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.util.UUID;

import static java.nio.charset.StandardCharsets.US_ASCII;
import static org.junit.jupiter.api.Assertions.*;

/** Derselbe HTTP-Handler wie im Container, ohne Socket, echte Zugangsdaten oder Dateizugriff. */
final class SignatureRequest extends HttpExchange {
    private final String auth = "Bearer " + UUID.randomUUID();
    private final Headers headers = new Headers();
    private final Headers response = new Headers();
    private final InputStream input;
    private final ByteArrayOutputStream output = new ByteArrayOutputStream();
    private int status = -1;
    private long size = -1;
    private boolean closed;

    SignatureRequest(byte[] document, byte[] cms) {
        var bytes = new ByteArrayOutputStream();
        bytes.writeBytes(document);
        bytes.writeBytes(cms);
        input = new ByteArrayInputStream(bytes.toByteArray());
        headers.set("Content-Type", "application/octet-stream");
        headers.set("Authorization", auth);
        headers.set("X-Document-Bytes", Integer.toString(document.length));
        headers.set("Content-Length", Integer.toString(bytes.size()));
    }

    JsonNode send(int expected) throws IOException {
        SignatureService.run(this, auth.getBytes(US_ASCII));
        assertTrue(closed);
        assertEquals(expected, status);
        assertEquals(output.size(), size);
        assertEquals("application/json", response.getFirst("Content-Type"));
        assertEquals("no-store", response.getFirst("Cache-Control"));
        var result = SignatureService.json.readTree(output.toByteArray());
        if (expected != 200) {
            assertFalse(result.has("report"));
            assertFalse(result.has("signatures"));
        }
        return result;
    }

    @Override public Headers getRequestHeaders() { return headers; }
    @Override public Headers getResponseHeaders() { return response; }
    @Override public URI getRequestURI() { return URI.create("/inspect"); }
    @Override public String getRequestMethod() { return "POST"; }
    @Override public InputStream getRequestBody() { return input; }
    @Override public OutputStream getResponseBody() { return output; }
    @Override public void sendResponseHeaders(int code, long length) { status = code; size = length; }
    @Override public int getResponseCode() { return status; }
    @Override public void close() { closed = true; }
    @Override public String getProtocol() { return "HTTP/1.1"; }
    @Override public HttpContext getHttpContext() { throw new UnsupportedOperationException(); }
    @Override public InetSocketAddress getRemoteAddress() { throw new UnsupportedOperationException(); }
    @Override public InetSocketAddress getLocalAddress() { throw new UnsupportedOperationException(); }
    @Override public Object getAttribute(String key) { throw new UnsupportedOperationException(); }
    @Override public void setAttribute(String key, Object value) { throw new UnsupportedOperationException(); }
    @Override public void setStreams(InputStream input, OutputStream output) { throw new UnsupportedOperationException(); }
    @Override public HttpPrincipal getPrincipal() { throw new UnsupportedOperationException(); }
}
