package buero;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;
import org.kapott.hbci.GV.HBCIJob;
import org.kapott.hbci.GV_Result.GVRDauerList;
import org.kapott.hbci.GV_Result.GVRDauerList.Dauer;
import org.kapott.hbci.GV_Result.GVRDauerNew;
import org.kapott.hbci.GV_Result.GVRDauerEdit;
import org.kapott.hbci.GV_Result.GVRTermUeb;
import org.kapott.hbci.manager.HBCIHandler;
import org.kapott.hbci.manager.HBCIUtils;
import org.kapott.hbci.structures.Konto;
import org.kapott.hbci.status.HBCIMsgStatus;
import org.kapott.hbci.structures.Value;
import static buero.Main.*;

final class Orders {
    private Orders() {}

    private static Dauer[] retrieve(HBCIHandler bank, Konto source) {
        HBCIJob list=Operation.LIST.prepare(bank,source);
        execute(bank,list);
        return ((GVRDauerList)list.getJobResult()).getEntries();
    }

    static ArrayNode list(HBCIHandler bank, Konto source) {
        ArrayNode result=JSON.createArrayNode();
        for (Dauer order:retrieve(bank,source)) result.add(standing(source,order));
        return result;
    }

    static ObjectNode standing(Konto source, Dauer o) {
        if (o.my==null || !source.iban.equals(str(o.my.iban).replace(" ","")) || o.other==null ||
            o.value==null || !"EUR".equals(o.value.getCurr()) || str(o.orderid).isBlank()) throw fail("account");
        return JSON.createObjectNode().put("id",o.orderid)
            .put("name",str(o.other.name)).put("iban",str(o.other.iban).replace(" ","")).put("bic",str(o.other.bic))
            .put("amount",BigDecimal.valueOf(o.value.getLongValue(),2).toPlainString())
            .put("purpose",Arrays.stream(o.usage).filter(Objects::nonNull).collect(Collectors.joining(" ")))
            .put("unit",o.timeunit).put("interval",o.turnus).put("day",o.execday)
            .put("first",iso(o.firstdate)).put("last",iso(o.lastdate));
    }

    // Only the fresh record from this same connection may supply the bank's order id.
    static Dauer verify(Konto source, Dauer[] rows, JsonNode expected, boolean delete) {
        String id=field(expected,"id");
        List<Dauer> matches=Arrays.stream(rows).filter(row->id.equals(row.orderid)).toList();
        if (matches.size()!=1 || !standing(source,matches.getFirst()).equals(expected)) throw fail("changed");
        Dauer original=matches.getFirst();
        // Editing must not silently remove a suspension or time-of-day constraint.
        if (delete ? !original.can_delete :
            !original.can_change || original.aus_available || !str(original.exectime).isBlank()) throw fail("unsupported");
        return original;
    }

    static void write(HBCIHandler bank, Konto source, JsonNode request, ObjectNode result, Dialog dialog) {
        String action=field(request,"action");
        Dauer original=null;
        if ("edit".equals(action) || "delete".equals(action))
            original=verify(source,retrieve(bank,source),request.path("original"),"delete".equals(action));

        HBCIJob task=build(bank,source,request,original,LocalDate.now(BERLIN));
        task.addToQueue(); // Local restrictions and pain schema must pass before the send decision.
        dialog.confirmWrite(request.get("payment"));
        requireAcknowledgement(executeQueued(bank,task));
        String reference=switch (task.getJobResult()) {
            case GVRDauerNew created -> created.getOrderId();
            case GVRDauerEdit changed -> changed.getOrderId();
            case GVRTermUeb future -> future.getOrderId();
            default -> null;
        };
        if (str(reference).isBlank()) reference="delete".equals(action) ? original.orderid : reference(request.path("payment"));
        result.put("reference",reference);
    }

    // HBCI4Java also reports isOK() on mere warnings. An earlier intermediate
    // acknowledgement is insufficient when the final TAN or VoP step is open.
    static void requireAcknowledgement(HBCIMsgStatus last) {
        Set<String> codes=new HashSet<>();
        for (var value:last.segStatus.getRetVals()) codes.add(value.code);
        for (var value:last.globStatus.getRetVals()) codes.add(value.code);
        if (!Collections.disjoint(codes,Set.of("3040","3945","3956"))) throw fail("failed");
        if (!(codes.contains("0010") || codes.contains("0020") ||
            codes.contains("3091") && codes.contains("3076"))) throw fail("failed");
    }

    static HBCIJob build(HBCIHandler bank, Konto source, JsonNode request, Dauer original, LocalDate today) {
        JsonNode p=request.path("payment");
        Operation op=switch (field(request,"action")) {
            case "transfer" -> {
                LocalDate when=date(field(p,"date"));
                if (when.isBefore(today)) throw fail("changed");
                yield when.isEqual(today) ? Operation.NOW : Operation.FUTURE;
            }
            case "create" -> Operation.CREATE;
            case "edit" -> Operation.EDIT;
            case "delete" -> Operation.DELETE;
            default -> throw fail("unsupported");
        };
        if (op==Operation.EDIT || op==Operation.DELETE) {
            if (original==null) throw fail("changed");
            if (op==Operation.DELETE) p=standing(source,original);
        }
        if (!"EUR".equals(source.curr) || str(source.bic).isBlank() ||
            op!=Operation.DELETE && !source.iban.equals(field(p,"debtorIban"))) throw fail("account");
        HBCIJob task=op.prepare(bank,source);
        if (original!=null) {
            task.setParam("orderid",original.orderid);
            if (!str(original.purposecode).isBlank()) task.setParam("purposecode",original.purposecode);
        }
        String debtor=p.path("debtorName").asText("");
        if (debtor.length()>70) throw fail("rejected");
        if (!debtor.isBlank()) task.setParam("src.name",debtor);
        recipient(task,p,null);
        if (op!=Operation.DELETE) {
            String id=reference(p);
            task.setParam("endtoendid",id);
            task.setParam("pmtinfid",id);
            task.setParam("sepaid",id);
            task.setExternalId(id);
        }
        if (op==Operation.FUTURE) task.setParam("date",field(p,"date"));
        if (op==Operation.CREATE || op==Operation.EDIT || op==Operation.DELETE) {
            JsonNode s=op==Operation.DELETE ? p : request.path("schedule");
            schedule(task,s,today,original);
        }
        return task;
    }

    static BigDecimal recipient(HBCIJob task, JsonNode p, Integer index) {
        String amount=field(p,"amount"), recipient=field(p,"iban"), name=field(p,"name");
        String purpose=p.path("purpose").asText(""), bic=p.path("bic").asText("");
        if (!amount.matches("(0|[1-9][0-9]{0,8})\\.[0-9]{2}") || amount.equals("0.00") ||
            !recipient.matches("[A-Z]{2}\\d{2}[A-Z0-9]{11,30}") || !HBCIUtils.checkIBANCRC(recipient) ||
            !bic.isEmpty() && !bic.matches("[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?") ||
            name.length()>70 || purpose.length()>140 || purpose.chars().anyMatch(Character::isISOControl))
            throw fail("rejected");
        BigDecimal value=new BigDecimal(amount);
        task.setParam("dst.iban",index,recipient);
        task.setParam("dst.name",index,name);
        if (!bic.isBlank()) task.setParam("dst.bic",index,bic);
        task.setParam("btg",index,new Value(value,"EUR"));
        if (!purpose.isEmpty()) task.setParam("usage",index,purpose);
        return value;
    }

    static String reference(JsonNode target) { return reference(field(target,"id")); }

    static String reference(String id) {
        UUID value=UUID.fromString(id);
        if (!value.toString().equalsIgnoreCase(id)) throw fail("rejected");
        return "SF"+value.toString().replace("-","");
    }

    private static void schedule(HBCIJob task, JsonNode s, LocalDate today, Dauer original) {
        String unit=field(s,"unit"), last=s.path("last").asText("");
        int interval=s.path("interval").intValue(), day=s.path("day").intValue();
        LocalDate first=date(field(s,"first"));
        if (!Set.of("W","M").contains(unit) || interval<1 || interval>99 || day<1 ||
            day>("M".equals(unit)?31:7) || !last.isEmpty() && date(last).isBefore(first) ||
            first.isBefore(today) && (original==null || !first.toString().equals(iso(original.firstdate))))
            throw fail("changed");
        task.setParam("firstdate",first.toString());
        task.setParam("timeunit",unit);
        task.setParam("turnus",interval);
        task.setParam("execday",day);
        if (!last.isEmpty()) task.setParam("lastdate",last);
    }
}
