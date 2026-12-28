package buero;

import java.io.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.kapott.hbci.GV_Result.GVRVoP.VoPResult;
import org.kapott.hbci.GV_Result.GVRVoP.VoPResultItem;
import org.kapott.hbci.GV_Result.GVRVoP.VoPStatus;
import static org.kapott.hbci.callback.HBCICallback.*;
import static buero.Main.*;
import static org.junit.jupiter.api.Assertions.*;

class DialogTest {
    private final ByteArrayOutputStream out=new ByteArrayOutputStream();
    private String transcript() { return out.toString(StandardCharsets.UTF_8); }
    private Dialog begin(String... answers) {
        StringBuilder text=new StringBuilder();
        for (String answer:answers) text.append(JSON.createObjectNode().put("answer",answer)).append('\n');
        return new Dialog(new BufferedReader(new StringReader(text.toString())),new PrintStream(out,true,StandardCharsets.UTF_8));
    }
    private String call(Dialog d, int kind, String data) {
        var b=new StringBuffer(data);
        d.callback(null,kind,"Überprüfen",TYPE_TEXT,b);
        return b.toString();
    }
    @Test void methodAndMediumOnlyFromBankOptions() {
        Dialog d=begin("920","Büro");
        assertEquals("920",call(d,NEED_PT_SECMECH,"910:pushTAN|920:chipTAN"));
        assertEquals("Büro",call(d,NEED_PT_TANMEDIA,"Büro|Mobil"));
        assertEquals("Büro",call(d,NEED_PT_TANMEDIA,"Büro|Mobil"));
        assertEquals(2,transcript().lines().count());
        assertTrue(transcript().contains("Büro"));
        assertThrows(Failure.class,()->call(begin("911"),NEED_PT_SECMECH,"910:pushTAN|920:chipTAN"));
        assertThrows(Failure.class,()->call(begin("Fremd"),NEED_PT_TANMEDIA,"Büro|Mobil"));
        assertEquals("Erstgerät",call(begin("Erstgerät"),NEED_PT_TANMEDIA,""));
    }
    @Test void pushApprovalAndRepeatCheckNeedExplicitAnswers() {
        Dialog d=begin("yes","yes","no");
        call(d,NEED_PT_DECOUPLED,"");
        call(d,NEED_PT_DECOUPLED_RETRY,"4");
        assertThrows(Failure.class,()->call(d,NEED_PT_DECOUPLED_RETRY,"4"));
        assertEquals("rejected",d.failure);
        assertEquals(3,transcript().lines().filter(s->s.contains("\"kind\":\"push\"")).count());
    }
    @Test void noTanEchoAndNoFurtherAttemptsAfterWrongPin() {
        Dialog d=begin("001983","002534");
        assertEquals("001983",call(d,NEED_PT_TAN,""));
        assertEquals("002534",call(d,NEED_PT_TAN,"020A5B"));
        assertTrue(transcript().contains("\"flicker\":\"020A5B\""));
        assertFalse(transcript().lines().findFirst().orElseThrow().contains("image"));
        assertTrue(transcript().contains("data:image/gif;base64,"));
        assertFalse(transcript().contains("001983"));
        assertFalse(transcript().contains("002534"));
        assertThrows(Failure.class,()->call(d,WRONG_PIN,""));
        assertEquals("auth",d.failure);
        assertThrows(Failure.class,()->call(d,NEED_PT_TAN,""));
        assertEquals(2,transcript().lines().count());
    }
    @Test void matrixAndQrImagesAreRasterOnly() {
        Dialog d=begin("000000","123456");
        String image="\u0089PNG\r\n\u001a\n"+"x".repeat(120);
        String payload="\0\timage/png\0\u0080"+image;
        assertEquals("000000",call(d,NEED_PT_PHOTOTAN,payload));
        assertEquals("123456",call(d,NEED_PT_QRTAN,payload));
        assertEquals(2,transcript().lines().filter(s->s.contains("data:image/png;base64,")).count());
        assertThrows(Failure.class,()->Dialog.image("<svg></svg>".getBytes(StandardCharsets.UTF_8)));
    }
    @Test void sendCannotBeSkippedReplayedOrConfirmedWithNo() {
        Dialog d=begin("yes");
        d.confirmWrite(null);
        assertThrows(Failure.class,()->d.confirmWrite(null));
        assertEquals(1,transcript().lines().count());
        assertThrows(Failure.class,()->begin("no").confirmWrite(null));
        assertThrows(Failure.class,()->begin().confirmWrite(null));
    }
    @Test void vopIncludesBankNoticeAndRequiresMatchingRecipientAndAmount() {
        var expected=JSON.createObjectNode().put("iban","DE12500105170648489890").put("amount","1.01").put("name","Testziel");
        var result=new VoPResult();
        var item=new VoPResultItem();
        item.setStatus(VoPStatus.CLOSE_MATCH);
        item.setName("Test-Ziel");
        item.setIban(expected.path("iban").asText());
        item.setAmount(new BigDecimal("1.01"));
        result.getItems().add(item);
        result.setVopId("synthetic-vop");
        result.setText("Hinweis der Bank");
        String message=Dialog.verification(result,expected);
        assertTrue(message.contains("Hinweis der Bank"));
        assertTrue(message.contains("Test-Ziel"));
        assertTrue(message.contains("Beinahe Übereinstimmung"));
        item.setAmount(new BigDecimal("1.00"));
        assertThrows(Failure.class,()->Dialog.verification(result,expected));
        item.setAmount(null);
        item.setIban("DE89370400440532013000");
        assertThrows(Failure.class,()->Dialog.verification(result,expected));
        result.getItems().clear();
        assertThrows(Failure.class,()->Dialog.verification(result,expected));
    }
}
