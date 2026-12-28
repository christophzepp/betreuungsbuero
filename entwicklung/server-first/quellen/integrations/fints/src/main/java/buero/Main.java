package buero;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import org.kapott.hbci.GV.HBCIJob;
import org.kapott.hbci.manager.HBCIHandler;
import org.kapott.hbci.manager.HBCIUtils;
import org.kapott.hbci.passport.HBCIPassportPinTanMemory;
import org.kapott.hbci.structures.Konto;
import org.kapott.hbci.status.HBCIMsgStatus;

/** One authenticated FinTS session per process. No secret-bearing files, CLI arguments or logs. */
public final class Main {
    private Main() {}
    static final ObjectMapper JSON = new ObjectMapper()
        .enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY, DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
    static final ZoneId BERLIN = ZoneId.of("Europe/Berlin");

    public static void main(String[] args) {
        // Reserve stdout exclusively for our private pipe, including during library initialization.
        PrintStream pipe = new PrintStream(new FileOutputStream(FileDescriptor.out),true,StandardCharsets.UTF_8);
        System.setOut(new PrintStream(OutputStream.nullOutputStream()));
        System.setErr(new PrintStream(OutputStream.nullOutputStream()));
        TimeZone.setDefault(TimeZone.getTimeZone(BERLIN));
        Locale.setDefault(Locale.GERMANY);
        HttpURLConnection.setFollowRedirects(false);
        System.setProperty("sun.net.http.retryPost", "false");
        System.setProperty("javax.xml.accessExternalDTD", "");
        System.setProperty("javax.xml.accessExternalSchema", "");
        System.setProperty("javax.xml.accessExternalStylesheet", "");
        run(new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8)), pipe);
    }

    static void run(BufferedReader input, PrintStream out) {
        Dialog dialog = new Dialog(input, out);
        ObjectNode result;
        try {
            JsonNode request = read(input);
            String action = field(request, "action");
            if (!Set.of("connect","sync","list","transfer","batch","create","edit","delete").contains(action))
                throw fail("unsupported");
            if (!"batch".equals(action) && (request.has("payments") || request.has("batchId"))) throw fail("rejected");
            String host = endpoint(field(request, "url"));
            String iban = field(request,"iban");
            if (!iban.matches("DE[0-9]{20}") || !iban.substring(4,12).equals(field(request,"blz")))
                throw fail("account");
            HBCIUtils.init(parameters(request), dialog);
            HBCIPassportPinTanMemory passport = passport(request, host);
            try (HBCIHandler bank = new HBCIHandler("300", passport)) {
                Konto account = Accounts.select(bank, request);
                result = JSON.createObjectNode().put("type","result").put("iban",account.iban)
                    .put("bic",str(account.bic)).put("holder",str(account.name)).put("currency",account.curr);
                switch (action) {
                    case "connect" -> {
                        Operation.describe(bank,account,result);
                        result.set("availableIbans",Accounts.available(passport.getAccounts(),iban));
                    }
                    case "sync" -> Accounts.sync(bank, account, request, result);
                    case "list" -> result.set("orders", Orders.list(bank, account));
                    case "batch" -> Batch.write(bank,account,request,result,dialog);
                    default -> Orders.write(bank, account, request, result, dialog);
                }
            } finally {
                passport.close();
            }
            if (dialog.failure != null) throw fail(dialog.failure);
        } catch (Exception | LinkageError e) {
            String code = dialog.failure != null ? dialog.failure : e instanceof Failure f ? f.code : "failed";
            result = JSON.createObjectNode().put("type","error").put("code",code);
        }
        send(out, result);
    }

    static Properties parameters(JsonNode r) {
        String id = field(r,"productId"), version = field(r,"version");
        if (!id.matches("[A-Za-z0-9_-]{1,25}") || !version.matches("[A-Za-z0-9._-]{1,5}")) throw fail("failed");
        Properties p = new Properties();
        p.setProperty("client.product.name",id);
        p.setProperty("client.product.version",version);
        p.setProperty("client.passport.PinTan.init","0"); // Never apply library defaults to the server hostname.
        p.setProperty("client.passport.PinTan.checkcert","1");
        p.setProperty("log.loglevel.default","0");
        p.setProperty("sepa.schema.validation","1");
        p.setProperty("feature.VOP","true");
        p.setProperty("vop.HKCCM.optout","false");
        p.setProperty("feature.PINTAN_DECOUPLED_REFRESH","true");
        return p;
    }

    // CommPinTan builds its HTTPS URL from host/path and a separate port.
    static String endpoint(String value) {
        URI u = URI.create(value);
        String host = u.getHost();
        if (!"https".equals(u.getScheme()) || host == null || !host.matches("[a-z0-9.-]+\\.[a-z]{2,}") ||
            host.endsWith(".local") || u.getRawUserInfo()!=null || u.getRawQuery()!=null ||
            u.getRawFragment()!=null || (u.getPort()!=-1 && u.getPort()!=443)) throw fail("failed");
        return host + (u.getRawPath().isEmpty()?"/":u.getRawPath());
    }

    static HBCIPassportPinTanMemory passport(JsonNode request, String host) {
        return configure(new HBCIPassportPinTanMemory(null) {
            // CommPinTan captures its HTTPS URL here. Recheck before every new connection,
            // even after a refresh of the bank's own advertised connection parameters.
            @Override public org.kapott.hbci.comm.Comm getCommInstance() {
                if (!host.equals(getHost()) || !Integer.valueOf(443).equals(getPort()) || !getCheckCert() ||
                    !str(getProxy()).isEmpty() || !str(getCertFile()).isEmpty() ||
                    HttpURLConnection.getFollowRedirects()) throw fail("failed");
                return super.getCommInstance();
            }
        },request,host);
    }

    static HBCIPassportPinTanMemory configure(HBCIPassportPinTanMemory p, JsonNode request, String host) {
        p.setCountry("DE");
        p.setBLZ(field(request,"blz"));
        p.setPort(443);
        p.setHost(host);
        p.setFilterType("Base64");
        p.setUserId(field(request,"userId"));
        String customer = request.path("customerId").asText("");
        p.setCustomerId(customer.isBlank()?p.getUserId():customer);
        p.setPIN(field(request,"pin"));
        if (!p.getCheckCert() || !p.getHost().equals(host)) throw fail("failed");
        return p;
    }

    static HBCIJob job(HBCIHandler bank, String name) {
        if (!bank.isSupported(name)) throw fail("unsupported");
        return bank.newJob(name);
    }

    static void execute(HBCIHandler bank, HBCIJob job) {
        job.addToQueue();
        executeQueued(bank,job);
    }

    static HBCIMsgStatus executeQueued(HBCIHandler bank, HBCIJob job) {
        var status=bank.execute();
        var ids=status.getCustomerIds();
        if (ids.size()!=1) throw fail("failed");
        var dialog=status.getDialogStatus(ids.getFirst());
        if (dialog==null) throw fail("failed");
        var messages=dialog.msgStatus;
        if (dialog.initStatus!=null && dialog.initStatus.isInvalidPIN() ||
            messages!=null && Arrays.stream(messages).anyMatch(m->m!=null && m.isInvalidPIN())) throw fail("auth");
        if (!status.isOK() || !job.getJobResult().isOK()) throw fail("failed");
        if (messages==null || messages.length==0) throw fail("failed");
        return messages[messages.length-1];
    }

    static JsonNode read(BufferedReader in) {
        try {
            String line = in.readLine();
            if (line == null || line.length()>65536) throw fail("rejected");
            JsonNode r = JSON.readTree(line);
            if (!r.isObject()) throw fail("failed");
            return r;
        } catch (IOException e) { throw fail("failed"); }
    }

    static void send(PrintStream out, JsonNode value) {
        out.println(value.toString());
        if (out.checkError()) throw fail("failed");
    }

    static String field(JsonNode r, String key) {
        String s = r.path(key).textValue();
        if (s==null || s.isBlank() || s.chars().anyMatch(Character::isISOControl)) throw fail("failed");
        return s;
    }

    static String str(String s) { return s==null ? "" : s; }
    static LocalDate date(String iso) { return LocalDate.parse(iso); }
    static String iso(Date date) {
        return date==null ? "" : java.time.Instant.ofEpochMilli(date.getTime()).atZone(BERLIN).toLocalDate().toString();
    }

    static RuntimeException fail(String code) { return new Failure(code); }
    static final class Failure extends RuntimeException {
        final String code;
        Failure(String code) { super(code); this.code = code; }
    }
}
