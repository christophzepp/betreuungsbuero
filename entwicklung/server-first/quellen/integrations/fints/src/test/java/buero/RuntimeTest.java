package buero;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.*;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.kapott.hbci.comm.Comm;
import org.kapott.hbci.manager.HBCIHandler;
import org.kapott.hbci.manager.HBCIUtils;
import org.kapott.hbci.manager.MsgGen;
import org.kapott.hbci.passport.HBCIPassportPinTanMemory;
import org.kapott.hbci.protocol.MSG;
import static buero.Main.*;
import static org.junit.jupiter.api.Assertions.*;

class RuntimeTest {
    @Test void packagedBankDirectory() {
        assertNotNull(getClass().getResource("/blz.properties"));
    }

    @Test void acceptsOnlyPinnedHttpsHostAndPath() {
        assertEquals("bank.invalid/FinTS",endpoint("https://bank.invalid:443/FinTS"));
        assertEquals("bank.invalid/",endpoint("https://bank.invalid"));
        for (String invalid:List.of("http://bank.invalid/path","https://user@bank.invalid/","https://127.0.0.1/",
            "https://host.local/", "https://bank.invalid:8443/", "https://bank.invalid/?ref=3","https://bank.invalid/#fragment"))
            assertThrows(RuntimeException.class,()->endpoint(invalid));
    }

    @Test void malformedInputDoesNotEchoSecrets() {
        for (String line:List.of("{\"pin\":\"SECRET\",\"action\":\"invalid\"}",
                "{\"pin\":\"SECRET\",\"pin\":\"SECRET2\"}", "{SECRET")) {
            var out=new ByteArrayOutputStream();
            run(new BufferedReader(new StringReader(line)),new PrintStream(out));
            assertTrue(out.toString().matches("\\{\"type\":\"error\",\"code\":\"(unsupported|failed)\"}\\R"));
        }
    }

    @Test void bankParametersCannotRedirectTheConfiguredLogin() {
        ObjectNode r=JSON.createObjectNode().put("productId","offline-id").put("version","0.8")
            .put("blz","37040044").put("userId","synthetic").put("pin","fixture-only");
        Dialog dialog=new Dialog(new BufferedReader(new StringReader("")),new PrintStream(OutputStream.nullOutputStream()));
        boolean redirects=java.net.HttpURLConnection.getFollowRedirects();
        java.net.HttpURLConnection.setFollowRedirects(false);
        HBCIUtils.init(parameters(r),dialog);
        var memory=passport(r,"bank.invalid/test");
        try {
            var data=new java.util.Properties();
            data.setProperty("CommList.CommParams.addr","other.invalid");
            memory.setBPD(data);
            assertEquals("bank.invalid/test",memory.getHost());
            // Creating CommPinTan builds a URL. Only ping would actually connect.
            assertNotNull(memory.getCommInstance());
            memory.setHost("other.invalid/test");
            assertThrows(Failure.class,memory::getCommInstance);
            memory.setHost("bank.invalid/test");
            memory.setPort(8443);
            assertThrows(Failure.class,memory::getCommInstance);
            memory.setPort(443);
            memory.setProxy("proxy.invalid:443");
            assertThrows(Failure.class,memory::getCommInstance);
        } finally {
            memory.close();
            HBCIUtils.done();
            java.net.HttpURLConnection.setFollowRedirects(redirects);
        }
    }

    @Test void memoryPassportRequestsFreshSystemIdWithoutRealNetwork() {
        ObjectNode r=JSON.createObjectNode().put("productId","offline-id").put("version","0.8")
            .put("blz","37040044").put("userId","synthetic").put("customerId","testcustomer").put("pin","fixture-only");
        Dialog dialog=new Dialog(new BufferedReader(new StringReader("")),new PrintStream(OutputStream.nullOutputStream()));
        HBCIUtils.init(parameters(r),dialog);
        List<String> messages=new ArrayList<>();
        var memory=new HBCIPassportPinTanMemory(null) {
            @Override public Comm getCommInstance() {
                return new Comm(this) {
                    @Override protected void ping(MSG msg) { messages.add(msg.toString(0)); }
                    @Override protected StringBuffer pong(MsgGen gen) { throw new IllegalStateException("Offline fixture"); }
                    @Override protected void closeConnection() {}
                };
            }
        };
        try {
            configure(memory,r,endpoint("https://test.invalid/pintan"));
            assertNull(memory.getFileName());
            assertEquals("0",memory.getSysId());
            assertEquals("test.invalid/pintan",memory.getHost());
            assertTrue(memory.getCheckCert());
            assertThrows(RuntimeException.class,()->new HBCIHandler("300",memory));
            assertNull(dialog.failure);
            assertFalse(messages.isEmpty());
            assertTrue(messages.getFirst().contains("HKSYN"));
            assertTrue(messages.getFirst().contains("offline-id"));
            assertTrue(messages.getFirst().contains("testcustomer"));
        } finally {
            memory.close();
            HBCIUtils.done();
        }
    }
}
