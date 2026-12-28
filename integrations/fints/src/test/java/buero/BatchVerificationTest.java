package buero;

import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import org.kapott.hbci.GV_Result.GVRVoP.*;
import org.kapott.hbci.status.HBCIMsgStatus;
import org.kapott.hbci.status.HBCIRetVal;
import static buero.Main.*;
import static org.junit.jupiter.api.Assertions.*;

class BatchVerificationTest {
    private final com.fasterxml.jackson.databind.node.ArrayNode payments=JSON.createArrayNode();
    private final VoPResult report=new VoPResult();
    private final VoPResultItem a=add("DE12500105170648489890","Testziel","10.09");
    private final VoPResultItem b=add("DE44500105175407324931","Zweites Ziel","20.02");
    private VoPResultItem add(String iban,String name,String amount) {
        payments.addObject().put("iban",iban).put("name",name).put("amount",amount);
        var item=new VoPResultItem();
        item.setIban(iban);
        item.setAmount(new BigDecimal(amount));
        item.setStatus(VoPStatus.MATCH);
        report.setVopId("synthetic-vop");
        report.getItems().addFirst(item);
        return item;
    }

    @Test void completeOneToOneMatchIndependentOfBankOrdering() {
        assertTrue(BatchVerification.review(report,payments).isEmpty());
        b.setStatus(VoPStatus.CLOSE_MATCH);
        b.setName("Zweites Testziel");
        report.setText("Bitte prüfen");
        String page=BatchVerification.review(report,payments).getFirst();
        for (String expected:new String[]{"Bitte prüfen","Zweites Testziel","Posten 2",b.getIban(),"20.02 EUR"})
            assertTrue(page.contains(expected));
        assertFalse(page.contains(a.getIban()));
        b.setAmount(BigDecimal.ONE);
        assertThrows(Failure.class,()->BatchVerification.review(report,payments));
        b.setAmount(null);
        b.setOriginal("Falscher Empfänger");
        assertThrows(Failure.class,()->BatchVerification.review(report,payments));
    }

    @Test void failClosedForMissingDuplicatePendingAndAmbiguousItems() {
        b.setStatus(VoPStatus.PENDING);
        assertThrows(Failure.class,()->BatchVerification.review(report,payments));
        b.setStatus(VoPStatus.MATCH);
        b.setIban(a.getIban());
        b.setAmount(a.getAmount());
        assertThrows(Failure.class,()->BatchVerification.review(report,payments));
        report.getItems().removeFirst();
        assertThrows(Failure.class,()->BatchVerification.review(report,payments));
        report.getItems().add(b);
        payments.set(1,payments.get(0));
        assertThrows(Failure.class,()->BatchVerification.review(report,payments));
    }

    @Test void longBankWarningsArePagedAndNeverTruncated() {
        a.setStatus(VoPStatus.NO_MATCH);
        b.setStatus(VoPStatus.NOT_APPLICABLE);
        a.setText("A".repeat(4500));
        b.setText("B".repeat(4500));
        var pages=BatchVerification.review(report,payments);
        assertEquals(2,pages.size());
        assertTrue(pages.get(0).contains(b.getText()));
        assertTrue(pages.get(1).contains(a.getText()));
        assertTrue(pages.stream().allMatch(page->page.length()<=8000));
        report.setText("X".repeat(8000));
        assertThrows(Failure.class,()->BatchVerification.review(report,payments));
    }

    @Test void itemLevelWarningCannotSilentlyFinalizeTheBatch() {
        var status=new HBCIMsgStatus();
        status.globStatus.addRetVal(new HBCIRetVal(null,null,null,"0010","",null));
        assertDoesNotThrow(()->Batch.requireAcknowledgement(status));
        status.segStatus.addRetVal(new HBCIRetVal("3",null,null,"3999","",null));
        assertThrows(Failure.class,()->Batch.requireAcknowledgement(status));
    }
}
