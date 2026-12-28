package buero;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.kapott.hbci.GV_Result.GVRKUms.BTag;
import org.kapott.hbci.GV_Result.GVRKUms.UmsLine;
import org.kapott.hbci.status.HBCIMsgStatus;
import org.kapott.hbci.status.HBCIRetVal;
import org.kapott.hbci.structures.Konto;
import org.kapott.hbci.structures.Saldo;
import org.kapott.hbci.structures.Value;
import static buero.Main.*;
import static buero.StatementWindows.*;
import static org.junit.jupiter.api.Assertions.*;

class StatementWindowsTest {
    private static final LocalDate NOW=LocalDate.of(2028,4,1);
    private final Konto account=new Konto("50010517","0648489890");
    private final com.fasterxml.jackson.databind.node.ObjectNode result=JSON.createObjectNode();

    StatementWindowsTest() { account.iban="DE12500105170648489890"; }

    private static Saldo saldo(LocalDate day,long cents) {
        var s=new Saldo();
        s.timestamp=Date.from(day.atStartOfDay(BERLIN).toInstant());
        s.value=new Value(cents,"EUR");
        return s;
    }

    private BTag entry(LocalDate d,long start) {
        var day=new BTag();
        day.my=account;
        day.start=saldo(d,start);
        day.end=saldo(d,start+1);
        var line=new UmsLine();
        line.bdate=day.end.timestamp;
        line.valuta=line.bdate;
        line.value=new Value(1,"EUR");
        day.addLine(line);
        return day;
    }

    @Test void splitWithoutOverlapAndRespectBankArchiveEvenAcrossLeapDay() {
        var calls=new ArrayList<String>();
        result.put("retentionDays",180);
        assertTrue(read(account,NOW.minusYears(1),NOW,NOW,result,(begin,end)->{
            calls.add(begin+"/"+end);
            return new Page(List.of(),false);
        }));
        assertEquals(List.of("2028-01-03/2028-04-01","2027-10-05/2028-01-02","2027-10-04/2027-10-04"),calls);
        assertEquals(1,result.get("gaps").size());
        var gap=result.get("gaps").get(0);
        assertEquals("retention",gap.path("reason").textValue());
        assertEquals("2027-04-01",gap.path("from").textValue());
        assertEquals("2027-10-03",gap.path("through").textValue());
        assertTrue(result.path("transactions").isEmpty());
    }

    @Test void completelyUnavailableArchiveDoesNotRequestAnyStatements() {
        result.put("retentionDays",90);
        read(account,NOW.minusYears(3),NOW.minusYears(2),NOW,result,(begin,end)->{ throw new AssertionError(); });
        assertEquals("2026-04-01",result.get("gaps").get(0).path("through").textValue());
        assertThrows(Failure.class,()->read(account,NOW,NOW.plusDays(1),NOW,result,(b,e)->null));
    }

    @Test void zeroDaysUsesTodayWhileMissingLimitStillAllowsHistory() {
        result.put("retentionDays",0);
        read(account,NOW.minusDays(1),NOW,NOW,result,(begin,end)->{
            assertEquals(NOW,begin);
            return new Page(List.of(),false);
        });
        assertEquals(NOW.minusDays(1).toString(),result.path("gaps").get(0).path("through").textValue());
        result.remove("retentionDays");
        read(account,NOW.minusDays(1),NOW,NOW,result,(begin,end)->{
            assertEquals(NOW.minusDays(1),begin);
            return new Page(List.of(),false);
        });
        assertTrue(result.path("gaps").isEmpty());
    }

    @Test void keepVerifiedTransactionsFromPartialResponsesAndStopOnFailure() {
        var calls=new ArrayList<LocalDate>();
        assertFalse(read(account,NOW.minusDays(365),NOW,NOW,result,(begin,end)->{
            calls.add(begin);
            if (calls.size()==3) throw Main.fail("failed");
            return new Page(List.of(entry(begin,100)),calls.size()==2);
        }));
        assertEquals(3,calls.size());
        assertEquals(2,result.path("transactions").size());
        var gaps=result.path("gaps");
        assertEquals(2,gaps.size());
        assertEquals("incomplete",gaps.get(0).path("reason").textValue());
        assertEquals(NOW.minusDays(180).toString(),gaps.get(0).path("through").textValue());
        assertEquals(NOW.minusDays(179).toString(),gaps.get(1).path("from").textValue());
    }

    @Test void noPartialSuccessForAuthFailureOrWrongAccount() {
        for (String code:List.of("auth","account","rejected")) {
            var failure=assertThrows(Failure.class,()->read(account,NOW.minusDays(100),NOW,NOW,result,(begin,end)->{
                if (!end.equals(NOW)) throw Main.fail(code);
                return new Page(List.of(entry(end,100)),false);
            }));
            assertEquals(code,failure.code);
        }
    }

    @Test void oversizedOlderWindowDoesNotPublishHalfItsRowsOrDiscardTheRecentWindow() {
        assertFalse(read(account,NOW.minusDays(100),NOW,NOW,result,(begin,end)->{
            if (end.equals(NOW)) return new Page(List.of(entry(begin,100)),false);
            var oversized=entry(end,100);
            oversized.lines.getFirst().addUsage("X".repeat(8001));
            return new Page(List.of(entry(begin,100),oversized),false);
        }));
        assertEquals(1,result.path("transactions").size());
        assertEquals(NOW.minusDays(89).toString(),result.path("transactions").get(0).path("bookingDate").textValue());
        assertEquals("incomplete",result.path("gaps").get(0).path("reason").textValue());
    }

    @Test void verifyCentBalancesAcrossWindowsAndWithinReports() {
        read(account,NOW.minusDays(100),NOW,NOW,result,(begin,end)->
            new Page(List.of(entry(end,end.equals(NOW)?101:100)),false));
        assertTrue(result.path("gaps").isEmpty());
        read(account,NOW.minusDays(100),NOW,NOW,result,(begin,end)->
            new Page(List.of(entry(end,100)),false));
        assertEquals("balance",result.path("gaps").get(0).path("reason").textValue());
        var day=entry(NOW,100);
        day.end.value=new Value(102,"EUR");
        read(account,NOW,NOW,NOW,result,(begin,end)->new Page(List.of(day),false));
        assertEquals("balance",result.path("gaps").get(0).path("reason").textValue());
        day.start=new Saldo();
        read(account,NOW,NOW,NOW,result,(begin,end)->new Page(List.of(day),false));
        assertTrue(result.path("gaps").isEmpty());
    }

    @Test void onlyFinalContinuationIsAnIncompleteStatement() {
        var status=new HBCIMsgStatus();
        status.segStatus.addRetVal(new HBCIRetVal("3",null,null,"3010","",null));
        assertFalse(incomplete(status));
        status.segStatus.addRetVal(new HBCIRetVal("3",null,null,"3040","",null));
        assertTrue(incomplete(status));
    }
}
