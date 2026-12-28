package buero;

import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import org.kapott.hbci.GV.*;
import org.kapott.hbci.GV_Result.GVRVoP.VoPResult;
import org.kapott.hbci.GV_Result.GVRVoP.VoPStatus;
import org.kapott.hbci.status.HBCIStatus;
import static buero.Main.*;
import static org.kapott.hbci.callback.HBCICallback.*;

/** Guard the library's HKVPP → HKVPA flow, including all-match results without a user callback. */
final class BatchVerification {
    private final JsonNode payments;
    private final HBCIJob order;
    private GVVoP check;
    private VoPResult approved, verified;
    private boolean sent, bankConfirmedMatch, authorizing, authorized;

    BatchVerification(JsonNode payments, HBCIJob order) {
        this.payments=payments;
        this.order=order;
    }

    void status(int tag, HBCIJob task) {
        if (tag==STATUS_SEND_TASK) {
            if (task instanceof GVVoPOptOut) throw fail("unsupported");
            if (task instanceof GVVoP vop) {
                if (check!=null && check!=vop || verified!=null || bankConfirmedMatch) throw fail("failed");
                check=vop; // The same check may poll for an outstanding report.
            }
            if (task instanceof GVVoPAuth) {
                if (verified==null || authorizing || bankConfirmedMatch ||
                    !("B"+verified.getVopId()).equals(task.getLowlevelParams().getProperty(task.getName()+".vopid")))
                    throw fail("failed");
                authorizing=true;
            }
            if (task instanceof GVMultiUebSEPA batch) {
                if (task!=order || check==null || !batch.haveVoP() || !batch.haveTan()) throw fail("unsupported");
                if (sent) {
                    // This is the protocol's one HKVPA continuation, never an application retry.
                    if (!authorizing || authorized) throw fail("failed");
                    authorized=true;
                }
                sent=true;
            }
        } else if (tag==STATUS_SEND_TASK_DONE && sent) {
            var result=task.getJobResult();
            if (task==check) {
                VoPResult report=check.getJobResult().getResult();
                if (report!=null && !str(report.getVopId()).isBlank()) {
                    var warnings=review(report,payments);
                    if (!warnings.isEmpty() && approved!=report) throw fail("failed");
                    verified=report;
                }
            }
            // 3091 is the institute's explicit match with no separate HKVPA required.
            if (verified==null && (hasMatch(result.getJobStatus()) || hasMatch(result.getGlobStatus())))
                bankConfirmedMatch=true;
        }
    }

    private static boolean hasMatch(HBCIStatus status) {
        if (status!=null) for (var code:status.getWarnings()) if ("3091".equals(code.code)) return true;
        return false;
    }

    void approve(VoPResult report, Object externalId, Consumer<String> ask) {
        if (!sent || approved!=null || bankConfirmedMatch || !order.getExternalId().equals(externalId))
            throw fail("failed");
        var notices=review(report,payments);
        if (notices.isEmpty()) throw fail("failed");
        for (String message:notices) ask.accept(message);
        approved=report;
    }

    void guardTan() {
        if (sent && !bankConfirmedMatch && verified==null) throw fail("failed");
    }

    void finish() {
        if (!sent || !(bankConfirmedMatch || verified!=null && authorized)) throw fail("failed");
    }

    static List<String> review(VoPResult report, JsonNode payments) {
        if (str(report.getVopId()).isBlank() || report.getItems().size()!=payments.size()) throw fail("failed");
        boolean[] used=new boolean[payments.size()];
        List<String> warnings=new ArrayList<>();
        for (var item:report.getItems()) {
            if (item.getStatus()==null || item.getStatus()==VoPStatus.PENDING) throw fail("failed");
            int match=-1;
            for (int i=0;i<payments.size();i++) {
                if (used[i]) continue;
                JsonNode p=payments.get(i);
                if (!field(p,"iban").equals(str(item.getIban()).replace(" ","")) ||
                    item.getAmount()!=null && item.getAmount().compareTo(new BigDecimal(field(p,"amount")))!=0 ||
                    !str(item.getOriginal()).isBlank() && !field(p,"name").equals(item.getOriginal())) continue;
                if (match>=0) throw fail("failed"); // Never guess between indistinguishable payees.
                match=i;
            }
            if (match<0) throw fail("failed");
            used[match]=true;
            if (item.getStatus()==VoPStatus.MATCH) continue;
            JsonNode p=payments.get(match);
            String text="Posten "+(match+1)+" · "+item.getStatus().getDescription()+"\n"+
                field(p,"name")+" · "+field(p,"iban")+" · "+field(p,"amount")+" EUR";
            if (!str(item.getName()).isBlank()) text+="\nName laut Bank · "+item.getName();
            if (!str(item.getText()).isBlank()) text+="\n"+item.getText();
            warnings.add(text);
        }
        if (warnings.isEmpty()) return List.of();
        List<String> pages=new ArrayList<>();
        String header="Empfängerprüfung für "+payments.size()+" Zahlungen\n"+str(report.getText());
        String footer="\nDas Geld kann an eine andere Person gehen. Diese Abweichungen trotzdem freigeben?";
        String page=header;
        for (String warning:warnings) {
            if (header.length()+warning.length()+footer.length()+2>8000) throw fail("failed");
            if (page.length()+warning.length()+footer.length()+2>8000) {
                pages.add(page+footer);
                page=header;
            }
            page+="\n\n"+warning;
        }
        pages.add(page+footer);
        return pages;
    }
}
