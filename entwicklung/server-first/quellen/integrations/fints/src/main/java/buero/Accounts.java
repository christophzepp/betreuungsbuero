package buero;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import org.kapott.hbci.GV.HBCIJob;
import org.kapott.hbci.GV_Result.GVRKUms;
import org.kapott.hbci.GV_Result.GVRSaldoReq;
import org.kapott.hbci.manager.HBCIHandler;
import org.kapott.hbci.manager.HBCIUtils;
import org.kapott.hbci.structures.Konto;
import org.kapott.hbci.structures.Value;
import static buero.Main.*;

final class Accounts {
    private Accounts() {}

    static Konto select(HBCIHandler handler, JsonNode request) {
        String iban = request.path("iban").asText();
        if (!iban.matches("DE[0-9]{20}") || !iban.substring(4,12).equals(request.path("blz").asText()))
            throw fail("account");
        Konto[] accounts = handler.getPassport().getAccounts();
        // Some banks put the IBAN/BIC only in HISPA, not the initial UPD.
        if (Arrays.stream(accounts).anyMatch(a -> str(a.iban).isBlank() ||
                iban.equals(a.iban) && str(a.bic).isBlank()) && handler.isSupported("SEPAInfo")) {
            execute(handler,job(handler,"SEPAInfo"));
            accounts = handler.getPassport().getAccounts();
        }
        return unique(accounts,iban);
    }

    static Konto unique(Konto[] accounts, String iban) {
        List<Konto> matches = Arrays.stream(accounts)
            .filter(a -> iban.equals(str(a.iban).replace(" ",""))).toList();
        if (matches.size()!=1 || !"EUR".equals(matches.get(0).curr)) throw fail("account");
        Konto selected = matches.get(0);
        selected.iban = iban;
        return selected;
    }

    static ArrayNode available(Konto[] accounts, String iban) {
        unique(accounts,iban);
        Map<String,Integer> counts=new HashMap<>();
        for (Konto a:accounts) counts.merge(str(a.iban).replace(" ",""),1,Integer::sum);
        ArrayNode result=JSON.createArrayNode();
        for (Konto a:accounts) {
            String id=str(a.iban).replace(" ","");
            if (counts.get(id)==1 && "EUR".equals(a.curr) && id.matches("DE[0-9]{20}") && HBCIUtils.checkIBANCRC(id))
                result.add(id);
        }
        return result;
    }

    private static void verify(Konto expected, Konto reported) {
        if (reported==null || !str(reported.curr).isBlank() && !"EUR".equals(reported.curr))
            throw fail("account");
        if (!str(reported.iban).isBlank()) {
            if (!expected.iban.equals(reported.iban.replace(" ",""))) throw fail("account");
            return;
        }
        // MT940 may use a domestic account number instead of the IBAN.
        if (str(reported.blz).isEmpty() || !reported.blz.equals(expected.blz) ||
            !str(reported.number).matches("[0-9]+") ||
            !reported.number.replaceFirst("^0+","").equals(str(expected.number).replaceFirst("^0+","")) ||
            !str(reported.subnumber).equals(str(expected.subnumber))) throw fail("account");
    }

    private static String amount(Value value) {
        if (value==null || !"EUR".equals(value.getCurr())) throw fail("account");
        return BigDecimal.valueOf(value.getLongValue(),2).toPlainString();
    }

    static void sync(HBCIHandler handler, Konto account, JsonNode request, ObjectNode result) {
        LocalDate from=date(request.path("from").asText()), through=date(request.path("through").asText());
        Operation method=Operation.describe(handler,account,result);
        if (method==null) throw fail("unsupported");
        boolean complete=StatementWindows.read(account,from,through,LocalDate.now(BERLIN),result,
            (begin,end)->StatementWindows.fetch(handler,method,account,begin,end));
        if (complete && result.path("capabilities").valueStream().anyMatch(v->"balance".equals(v.textValue()))) {
            HBCIJob balance=Operation.BALANCE.prepare(handler,account);
            try { execute(handler,balance); }
            catch (Failure e) {
                if ("failed".equals(e.code)) return; // Optional balance cannot invalidate booked statements.
                throw e;
            }
            GVRSaldoReq.Info[] rows=((GVRSaldoReq)balance.getJobResult()).getEntries();
            if (rows.length==1 && rows[0].ready!=null && rows[0].ready.timestamp!=null) {
                verify(account,rows[0].konto);
                result.put("balance",amount(rows[0].ready.value));
                result.put("balanceDay",iso(rows[0].ready.timestamp));
            }
        }
    }

    // Same-day identical bookings can be legitimate. Occurrences are counted
    // per identity, never per page or requested interval. Ignore pending items.
    static void booked(Konto account, List<GVRKUms.BTag> days, LocalDate from, LocalDate through, ArrayNode output) {
        booked(account,days,from,through,output,Main.JSON.createArrayNode());
    }
    static void booked(Konto account, List<GVRKUms.BTag> days, LocalDate from, LocalDate through, ArrayNode output, ArrayNode refs) {
        Map<String,Integer> seen=new HashMap<>();
        for (GVRKUms.BTag day:days) {
            verify(account,day.my);
            for (GVRKUms.UmsLine row:day.lines) {
                if (row.bdate==null || row.valuta==null) throw fail("failed");
                LocalDate booked=date(iso(row.bdate));
                if (booked.isBefore(from)||booked.isAfter(through)) throw fail("range");
                String amount=amount(row.value), valueDate=iso(row.valuta);
                String party=row.other==null?"":(str(row.other.name)+" "+str(row.other.name2)).trim();
                String purpose=row.usage==null?"":String.join(" ",row.usage).trim();
                if (purpose.isEmpty()) purpose=str(row.text);
                if (party.length()>2000 || purpose.length()>8000 || output.size()>=50000) throw fail("limit");
                String bankId=str(row.id).trim();
                if (bankId.isEmpty() || bankId.equalsIgnoreCase("NOTPROVIDED") || bankId.equalsIgnoreCase("NONREF")) {
                    bankId=String.join("\0",valueDate,amount,party,purpose,str(row.instref),str(row.endToEndId),
                        row.other==null?"":str(row.other.iban),String.valueOf(row.isStorno));
                }
                String key=booked+":"+digest(account.iban+"\0"+bankId);
                int occurrence=seen.merge(key,1,Integer::sum);
                String id="ft:"+key+":"+occurrence;
                if (amount.startsWith("-") && !row.isStorno && row.other!=null) {
                    String iban=str(row.other.iban).replace(" ","").toUpperCase(java.util.Locale.ROOT);
                    String ref=str(row.endToEndId).trim();
                    if (ref.equalsIgnoreCase("NOTPROVIDED") || ref.equalsIgnoreCase("NONREF")) ref="";
                    if (iban.matches("[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}") && ref.length()<=35)
                        refs.addObject().put("id",id).put("iban",iban).put("endToEndId",ref);
                }
                output.addObject().put("id",id)
                    .put("bookingDate",booked.toString()).put("valueDate",valueDate)
                    .put("currency","EUR").put("amount",amount).put("counterparty",party).put("purpose",purpose);
            }
        }
    }
    private static String digest(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch(NoSuchAlgorithmException e) { throw fail("failed"); }
    }
}
