package buero;

import com.fasterxml.jackson.databind.node.ObjectNode;
import org.kapott.hbci.GV.HBCIJob;
import org.kapott.hbci.GV.HBCIJobImpl;
import org.kapott.hbci.bpd.VoPParameter;
import org.kapott.hbci.manager.HBCIHandler;
import org.kapott.hbci.structures.Konto;
import static buero.Main.*;

/** Match an institute's BPD to the authenticated account's UPD on every connection. */
enum Operation {
    CAMT("sync","KUmsAllCamt","HKCAZ"), MT940("sync","KUmsAll","HKKAZ"),
    BALANCE("balance","SaldoReq","HKSAL"),
    NOW("transfer","UebSEPA","HKCCS"), FUTURE("scheduled","TermUebSEPA","HKCSE"),
    LIST("list","DauerSEPAList","HKCDB"), CREATE("create","DauerSEPANew","HKCDE"),
    EDIT("edit","DauerSEPAEdit","HKCDN"), DELETE("delete","DauerSEPADel","HKCDL"),
    BATCH("batch","MultiUebSEPA","HKCCM");

    final String capability, jobName, code;
    Operation(String capability, String jobName, String code) {
        this.capability=capability;
        this.jobName=jobName;
        this.code=code;
    }

    private HBCIJob permitted(HBCIHandler bank, Konto source) {
        if (source.allowedGVs!=null && !source.allowedGVs.contains(code)) return null;
        if (this!=CAMT && this!=MT940 && this!=BALANCE && this!=LIST && str(source.bic).isBlank()) return null;
        if (!bank.isSupported(jobName)) return null;
        HBCIJob task=bank.newJob(jobName);
        if (task.getMinSigs()>1 || !code.equals(((HBCIJobImpl<?>)task).getHBCICode())) return null;
        if (this==BATCH) {
            // No implicit batch rights, opt-out or fallback to individual payments.
            if (source.allowedGVs==null || batchLimit(task)<2 || !bank.isSupported("VoP")) return null;
            var params=VoPParameter.parse(bank.getPassport().getBPD());
            if (params==null || !params.getGvCodes().contains(code) || params.getFormats().isEmpty()) return null;
            Batch.checkRights(bank,source,java.math.BigDecimal.ZERO);
        }
        return task;
    }

    static int batchLimit(HBCIJob task) {
        String max=task.getJobRestrictions().getProperty("maxnum","");
        return max.matches("[0-9]{1,7}") ? Math.min(50,Integer.parseInt(max)) : 0;
    }

    HBCIJob prepare(HBCIHandler bank, Konto source) {
        HBCIJob task=permitted(bank,source);
        if (task==null) throw fail("unsupported");
        task.setParam(this==CAMT || this==MT940 || this==BALANCE ? "my":"src",source);
        return task;
    }

    static Operation describe(HBCIHandler bank, Konto source, ObjectNode result) {
        var supported=result.putArray("capabilities");
        result.remove("retentionDays");
        Operation statements=null;
        for (Operation op:values()) {
            if (op==MT940 && statements!=null) continue;
            HBCIJob task;
            // A malformed or incompatible optional job must not break account discovery.
            try { task=op.permitted(bank,source); }
            catch (RuntimeException e) { continue; }
            if (task==null) continue;
            if (op==CAMT || op==MT940) {
                statements=op;
                String days=task.getJobRestrictions().getProperty("timerange","");
                if (days.matches("[0-9]{1,4}"))
                    result.put("retentionDays",Integer.parseInt(days));
            }
            supported.add(op.capability);
        }
        return statements;
    }
}
