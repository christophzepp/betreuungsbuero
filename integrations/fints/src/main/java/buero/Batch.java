package buero;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Properties;
import org.kapott.hbci.GV.HBCIJob;
import org.kapott.hbci.manager.HBCIHandler;
import org.kapott.hbci.manager.HBCIUtilsInternal;
import org.kapott.hbci.passport.AbstractPinTanPassport;
import org.kapott.hbci.structures.Konto;
import static buero.Main.*;

/** Exactly one HKCCM. Never split, replay or silently reschedule an authorized order. */
final class Batch {
    private Batch() {}

    static void write(HBCIHandler bank, Konto source, JsonNode request, ObjectNode result, Dialog dialog) {
        LocalDate today=LocalDate.now(BERLIN);
        HBCIJob task=build(bank,source,request,today);
        task.addToQueue(); // Includes pain schema validation and calculation of the FinTS total.
        dialog.confirmBatch(request.get("payments"),task);
        if (!today.equals(LocalDate.now(BERLIN))) throw fail("changed");
        var status=executeQueued(bank,task);
        requireAcknowledgement(status);
        dialog.requireVerifiedBatch();
        result.put("reference",task.getExternalId());
    }

    static void requireAcknowledgement(org.kapott.hbci.status.HBCIMsgStatus status) {
        Orders.requireAcknowledgement(status);
        // An unknown item-level warning must not turn a potentially partial batch into success.
        for (var value:status.segStatus.getWarnings())
            if (!java.util.Set.of("3076","3091","3920").contains(value.code)) throw fail("failed");
    }

    static HBCIJob build(HBCIHandler bank, Konto source, JsonNode request, LocalDate today) {
        JsonNode payments=request.path("payments");
        if (!"batch".equals(field(request,"action")) || request.has("payment") || request.has("original") ||
            request.has("schedule") || !payments.isArray() || payments.size()<2 || payments.size()>50)
            throw fail("rejected");
        String id=Orders.reference(field(request,"batchId"));
        String debtor=field(payments.get(0),"debtorName"), bic=payments.get(0).path("debtorBic").asText("");
        if (debtor.length()>70 || !"EUR".equals(source.curr) || str(source.bic).isBlank() ||
            !bic.isEmpty() && !bic.replaceFirst("XXX$","").equals(source.bic.replaceFirst("XXX$","")))
            throw fail("account");
        HBCIJob task=Operation.BATCH.prepare(bank,source);
        if (payments.size()>Operation.batchLimit(task)) throw fail("unsupported");
        task.setParam("src.name",debtor);
        task.setParam("pmtinfid",id);
        task.setParam("sepaid",id);
        task.setExternalId(id);
        if ("J".equals(task.getJobRestrictions().getProperty("cansingletransfer"))) task.setParam("batchbook","0");
        var identifiers=new HashSet<String>();
        identifiers.add(id);
        BigDecimal total=BigDecimal.ZERO;
        for (int i=0;i<payments.size();i++) {
            JsonNode p=payments.get(i);
            if (!today.toString().equals(field(p,"date"))) throw fail("changed");
            if (!source.iban.equals(field(p,"debtorIban")) || !debtor.equals(field(p,"debtorName")) ||
                !bic.equals(p.path("debtorBic").textValue())) throw fail("account");
            String ref=Orders.reference(p);
            if (!identifiers.add(ref)) throw fail("rejected");
            task.setParam("endtoendid",i,ref);
            total=total.add(Orders.recipient(task,p,i));
        }
        checkRights(bank,source,total);
        return task;
    }

    // Konto.allowedGVs alone omits the per-account signature count and amount ceilings.
    static void checkRights(HBCIHandler bank, Konto source, BigDecimal total) {
        if (!(bank.getPassport() instanceof AbstractPinTanPassport passport) ||
            !"J".equals(passport.getPinTanInfo("HKCCM"))) throw fail("unsupported");
        Konto[] accounts=passport.getAccounts();
        Konto live=Accounts.unique(accounts,source.iban);
        if (!str(source.bic).equals(str(live.bic)) || live.allowedGVs==null ||
            java.util.Collections.frequency(live.allowedGVs,"HKCCM")!=1) throw fail("unsupported");
        int index=0;
        while (accounts[index]!=live) index++; // Accounts.unique returned this exact entry, even for sparse UPDs.
        String account=HBCIUtilsInternal.withCounter("KInfo",index);
        String gv=HBCIUtilsInternal.withCounter(account+".AllowedGV",live.allowedGVs.indexOf("HKCCM"));
        Properties upd=passport.getUPD();
        if (!upd.getProperty(gv+".reqSigs","").matches("[01]")) throw fail("unsupported");
        checkLimit(upd,account+".KLimit.BTG",total);
        checkLimit(upd,gv,total);
    }

    private static void checkLimit(Properties upd, String prefix, BigDecimal total) {
        String raw=upd.getProperty(prefix+".value");
        if (raw==null) return;
        if (!"EUR".equals(upd.getProperty(prefix+".curr")) || !raw.matches("[0-9]+([.,][0-9]{0,2})?") ||
            total.compareTo(new BigDecimal(raw.replace(',','.')))>0) throw fail("unsupported");
    }
}
