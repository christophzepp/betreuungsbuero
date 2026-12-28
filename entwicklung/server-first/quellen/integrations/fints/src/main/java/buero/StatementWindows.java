package buero;

import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import org.kapott.hbci.GV.HBCIJob;
import org.kapott.hbci.GV_Result.GVRKUms;
import org.kapott.hbci.GV_Result.GVRKUms.BTag;
import org.kapott.hbci.manager.HBCIHandler;
import org.kapott.hbci.status.HBCIMsgStatus;
import org.kapott.hbci.structures.Konto;
import org.kapott.hbci.structures.Saldo;
import static buero.Main.*;

/** Separate read jobs on the same in-memory passport. Never infer gaps from days without bookings. */
final class StatementWindows {
    private StatementWindows() {}
    record Page(List<BTag> days, boolean incomplete) {}
    interface Reader { Page fetch(LocalDate from, LocalDate through); }
    record Gap(LocalDate from, LocalDate through, String reason) {}

    static Page fetch(HBCIHandler bank, Operation method, Konto account, LocalDate from, LocalDate through) {
        HBCIJob task=method.prepare(bank,account);
        task.setParam("startdate",java.sql.Date.valueOf(from));
        task.setParam("enddate",java.sql.Date.valueOf(through));
        task.addToQueue();
        HBCIMsgStatus last=executeQueued(bank,task);
        GVRKUms response=(GVRKUms)task.getJobResult();
        List<BTag> days=response.getDataPerDay(); // Forces lazy MT940 parsing before checking restMT940.
        boolean incomplete=response.restMT940!=null && !response.restMT940.toString().isBlank();
        return new Page(days,incomplete || incomplete(last));
    }

    static boolean incomplete(HBCIMsgStatus last) {
        // Intermediate 3040 pages have already been handled by the library.
        for (var value:last.segStatus.getWarnings())
            if (!Set.of("3010","3076","3920").contains(value.code)) return true;
        for (var value:last.globStatus.getWarnings())
            if (Set.of("3040","3956").contains(value.code)) return true;
        return false;
    }

    private static long bytes(ArrayNode items) {
        long count=0;
        for (var item:items) count+=item.toString().getBytes(StandardCharsets.UTF_8).length+1L;
        return count;
    }

    // Work backwards so an inaccessible archive cannot prevent a recent sync.
    // A failed job ends the dialog; only already verified pages can be returned.
    static boolean read(Konto account, LocalDate from, LocalDate through, LocalDate today, ObjectNode result, Reader reader) {
        if (from.isAfter(through) || through.isAfter(today)) throw fail("range");
        result.put("from",from.toString()).put("through",through.toString());
        var rows=result.putArray("transactions");
        var references=result.putArray("references");
        var gaps=new ArrayList<Gap>();
        int days=result.path("retentionDays").asInt(-1);
        if (days>=0 && from.isBefore(today.minusDays(days))) {
            LocalDate first=today.minusDays(days);
            gaps.add(new Gap(from,through.isBefore(first) ? through:first.minusDays(1),"retention"));
            from=first;
        }
        var balances=new Balances();
        long start=System.nanoTime();
        long remaining=16L*1024*1024-65536; // Reserve space for the result envelope and gap metadata.
        boolean canContinue=true;
        LocalDate end=through;
        int pages=0;
        while (!end.isBefore(from)) {
            // Bound unattended network work even when no retention limit is supplied.
            if (pages>=112 || System.nanoTime()-start>TimeUnit.SECONDS.toNanos(120)) {
                gaps.add(new Gap(from,end,"incomplete"));
                canContinue=false;
                break;
            }
            LocalDate begin=end.minusDays(89);
            if (begin.isBefore(from)) begin=from;
            Page page;
            try { page=reader.fetch(begin,end); }
            catch (Failure e) {
                if (pages==0 || !"failed".equals(e.code)) throw e;
                gaps.add(new Gap(from,end,"incomplete"));
                canContinue=false;
                break;
            }
            // Admit whole windows only. No incomplete set of same-day occurrence IDs
            // is published merely to fit the application's row or pipe limits.
            ArrayNode nextRows=JSON.createArrayNode(),nextRefs=JSON.createArrayNode();
            try {
                Accounts.booked(account,page.days(),begin,end,nextRows,nextRefs);
                remaining-=bytes(nextRows)+bytes(nextRefs);
                if (rows.size()+nextRows.size()>50000 || remaining<0) throw fail("limit");
            } catch (Failure e) {
                if (pages==0 || !"limit".equals(e.code)) throw e;
                gaps.add(new Gap(from,end,"incomplete"));
                canContinue=false;
                break;
            }
            rows.addAll(nextRows);
            references.addAll(nextRefs);
            if (page.incomplete()) {
                gaps.add(new Gap(begin,end,"incomplete"));
                balances=new Balances();
            } else if (balances.mismatch(page.days())) {
                gaps.add(new Gap(begin,end,"balance"));
            }
            end=begin.minusDays(1);
            pages++;
        }
        var output=result.putArray("gaps");
        for (Gap gap:gaps.reversed()) output.addObject().put("from",gap.from().toString())
            .put("through",gap.through().toString()).put("reason",gap.reason());
        return canContinue;
    }

    private static final class Balances {
        private Saldo next;
        private static boolean dated(Saldo saldo) {
            return saldo!=null && saldo.timestamp!=null && saldo.value!=null && "EUR".equals(saldo.value.getCurr());
        }

        boolean mismatch(List<BTag> days) {
            var ordered=new ArrayList<>(days);
            // An undated balance may be HBCI4Java's synthetic zero, never use it as evidence.
            boolean comparable=ordered.stream().allMatch(day->dated(day.start) && dated(day.end));
            if (comparable) ordered.sort(Comparator.comparing(day->day.start.timestamp));
            boolean mismatch=false;
            for (var day:ordered.reversed()) {
                if (dated(day.start) && dated(day.end)) {
                    long expected=day.start.value.getLongValue();
                    for (var entry:day.lines) expected=Math.addExact(expected,entry.value.getLongValue());
                    if (expected!=day.end.value.getLongValue()) mismatch=true;
                }
                if (comparable && next!=null && day.end.timestamp.before(next.timestamp) &&
                    day.end.value.getLongValue()!=next.value.getLongValue()) mismatch=true;
                next=comparable ? day.start:null;
            }
            return mismatch;
        }
    }
}
