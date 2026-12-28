package buero;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import org.kapott.hbci.GV_Result.GVRKUms;
import org.kapott.hbci.structures.Konto;
import org.kapott.hbci.structures.Value;
import java.time.LocalDate;
import java.util.Date;
import java.util.List;

class AccountsTest {
    private static final String IBAN="DE12500105170648489890";
    private static final LocalDate DATE=LocalDate.of(2017,3,26);
    private static Konto account() {
        var a=new Konto("50010517","0648489890");
        a.iban=IBAN;
        return a;
    }
    private static GVRKUms.BTag day() {
        var d=new GVRKUms.BTag();
        d.my=account();
        for (int i=0;i<2;i++) {
            var line=new GVRKUms.UmsLine();
            line.bdate=Date.from(DATE.atStartOfDay(Main.BERLIN).toInstant());
            line.valuta=Date.from(DATE.plusDays(1).atStartOfDay(Main.BERLIN).toInstant());
            line.value=new Value(-1L,"EUR");
            line.addUsage("Prüfbuchung");
            line.other=account();
            line.other.name="Künstlicher Empfänger";
            d.addLine(line);
        }
        return d;
    }
    @Test void accessRequiresUniqueEurMatch() {
        var one=account();
        assertSame(one,Accounts.unique(new Konto[]{one},IBAN));
        assertThrows(Main.Failure.class,()->Accounts.unique(new Konto[]{one,account()},IBAN));
        assertThrows(Main.Failure.class,()->Accounts.unique(new Konto[]{one},"DE89370400440532013000"));
        one.curr="CHF";
        assertThrows(Main.Failure.class,()->Accounts.unique(new Konto[]{one},IBAN));
    }
    @Test void accountDiscoveryRequiresVerifiedPrimaryAndUniqueEurAccounts() {
        var primary=account();
        var other=account();
        other.iban="DE89 3704 0044 0532 0130 00";
        var invalid=account();
        invalid.iban="DE88370400440532013000";
        var one=Main.JSON.createArrayNode().add(IBAN);
        assertThrows(Main.Failure.class,()->Accounts.available(new Konto[]{other},IBAN));
        assertThrows(Main.Failure.class,()->Accounts.available(new Konto[]{primary,account()},IBAN));
        assertEquals(one,Accounts.available(new Konto[]{primary,invalid,other,other},IBAN));
        assertEquals(one.deepCopy().add("DE89370400440532013000"),
            Accounts.available(new Konto[]{primary,other,invalid},IBAN));
        other.curr="USD";
        assertEquals(one,Accounts.available(new Konto[]{primary,other},IBAN));
    }
    @Test void overlappingHistoricalWindowsGiveStableBookingIdentities() {
        var first=Main.JSON.createArrayNode();
        var second=Main.JSON.createArrayNode();
        Accounts.booked(account(),List.of(day()),DATE.minusYears(5),DATE.plusDays(1),first);
        Accounts.booked(account(),List.of(day()),DATE,DATE,second);
        assertEquals(first,second);
        assertEquals(2,first.size());
        assertNotEquals(first.get(0).get("id"),first.get(1).get("id"));
        assertEquals("-0.01",first.get(0).get("amount").asText());
        assertEquals("2017-03-26",first.get(0).get("bookingDate").asText());
        assertEquals("2017-03-27",first.get(0).get("valueDate").asText());
    }
    @Test void debitReferenceBelongsToOneBookedRowAndExcludesReversals() {
        var d=day();
        d.lines.get(0).endToEndId="SF00112233445566778899001122334455";
        d.lines.get(1).isStorno=true;
        var rows=Main.JSON.createArrayNode();
        var refs=Main.JSON.createArrayNode();
        Accounts.booked(account(),List.of(d),DATE,DATE,rows,refs);
        assertEquals(2,rows.size());
        assertEquals(1,refs.size());
        assertEquals(rows.get(0).get("id"),refs.get(0).get("id"));
        assertEquals(IBAN,refs.get(0).get("iban").asText());
        assertEquals(d.lines.get(0).endToEndId,refs.get(0).get("endToEndId").asText());
    }
    @Test void rejectWrongAccountOrDateOrCurrency() {
        var rows=Main.JSON.createArrayNode();
        var d=day();
        assertThrows(Main.Failure.class,()->Accounts.booked(account(),List.of(d),DATE.minusDays(1),DATE.minusDays(1),rows));
        d.my.iban="DE89370400440532013000";
        assertThrows(Main.Failure.class,()->Accounts.booked(account(),List.of(d),DATE,DATE,rows));
        d.my.iban=null;
        d.lines.getFirst().value=new Value(100L,"USD");
        assertThrows(Main.Failure.class,()->Accounts.booked(account(),List.of(d),DATE,DATE,rows));
        assertTrue(rows.isEmpty());
    }
}
