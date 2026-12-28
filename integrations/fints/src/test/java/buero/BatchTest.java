package buero;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.*;
import java.time.LocalDate;
import java.util.List;
import java.util.Properties;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.kapott.hbci.GV.*;
import org.kapott.hbci.manager.HBCIHandler;
import org.kapott.hbci.manager.HBCIUtils;
import org.kapott.hbci.passport.AbstractHBCIPassport;
import org.kapott.hbci.status.HBCIRetVal;
import org.kapott.hbci.structures.Konto;
import static buero.Main.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.kapott.hbci.callback.HBCICallback.*;

class BatchTest {
    private static final String DEBTOR="DE89370400440532013000", FIRST="DE12500105170648489890", SECOND="DE44500105175407324931";
    private static final LocalDate NOW=LocalDate.of(2028,1,1);
    private final ObjectNode request=JSON.createObjectNode().put("action","batch").put("productId","offline")
        .put("version","0.8").put("blz","37040044").put("userId","synthetic").put("pin","fixture-only")
        .put("batchId","65cd0a70-f8a9-4c75-9b46-c9a6f66d2848");
    private final Properties bpd=new Properties(), upd=new Properties();
    private final ByteArrayOutputStream out=new ByteArrayOutputStream();
    private final Dialog dialog=new Dialog(new BufferedReader(new StringReader("{\"answer\":\"yes\"}\n".repeat(4))),new PrintStream(out));
    private HBCIHandler bank;
    private Konto source;
    private ObjectNode second;

    @BeforeEach void setup() {
        HBCIUtils.init(parameters(request),dialog);
        var passport=passport(request,"bank.invalid/test");
        bpd.setProperty("BPA.numgva","1");
        bpd.setProperty("Params.SammelUebSEPAPar1.SegHead.code","HICCMS");
        bpd.setProperty("Params.SammelUebSEPAPar1.ParSammelUebSEPA.maxnum","50");
        bpd.setProperty("Params.SammelUebSEPAPar1.ParSammelUebSEPA.needtotal","J");
        bpd.setProperty("Params.SammelUebSEPAPar1.ParSammelUebSEPA.cansingletransfer","J");
        bpd.setProperty("Params.SEPAInfoPar1.SegHead.code","HISPAS");
        bpd.setProperty("Params.SEPAInfoPar1.ParSEPAInfo.suppformats","urn:iso:std:iso:20022:tech:xsd:pain.001.001.09");
        bpd.setProperty("Params.VoPCheckPar1.SegHead.code","HIVPPS");
        bpd.setProperty("Params.VoPCheckPar1.ParVoPCheck.segcode","HKCCM");
        bpd.setProperty("Params.VoPCheckPar1.ParVoPCheck.suppreports","urn:iso:std:iso:20022:tech:xsd:pain.002.001.10");
        bpd.setProperty("Params.PinTanPar1.ParPinTan.PinTanGV.segcode","HKCCM");
        bpd.setProperty("Params.PinTanPar1.ParPinTan.PinTanGV.needtan","J");
        upd.setProperty("KInfo.KTV.number","111");
        upd.setProperty("KInfo_2.KTV.number","0532013000");
        upd.setProperty("KInfo_2.KTV.iban",DEBTOR);
        upd.setProperty("KInfo_2.KTV.bic","COBADEFFXXX");
        upd.setProperty("KInfo_2.cur","EUR");
        upd.setProperty("KInfo_2.name1","Testkonto");
        upd.setProperty("KInfo_2.AllowedGV.code","HKCCS");
        upd.setProperty("KInfo_2.AllowedGV_2.code","HKCCM");
        upd.setProperty("KInfo_2.AllowedGV_2.reqSigs","1");
        passport.setBPD(bpd);
        passport.setUPD(upd);
        bank=new HBCIHandler("300",passport,true); // Local queue only. No execute or real communication.
        source=Accounts.unique(passport.getAccounts(),DEBTOR);
        var payments=request.putArray("payments");
        var first=payments.addObject().put("date",NOW.toString()).put("amount","10.09").put("name","Testziel")
            .put("iban",FIRST).put("bic","INGDDEFFXXX").put("purpose","Beitrag & Test")
            .put("debtorIban",DEBTOR).put("debtorName",source.name).put("debtorBic","COBADEFF")
            .put("id","13021bd6-1533-4fbd-ae6b-7942d4d56cf7");
        second=first.deepCopy().put("amount","20.02").put("name","Zweites Ziel").put("iban",SECOND).put("bic","")
            .put("purpose","Zweiter Test").put("id","c3ecbcf8-e855-4382-a37d-aeb7cc41b084");
        payments.add(second);
    }

    @AfterEach void close() {
        if (bank!=null) bank.close();
        HBCIUtils.done();
    }

    private HBCIJob build() { return Batch.build(bank,source,request,NOW); }

    @Test void oneRealHkccmWithExactSumAndPerPaymentReferences() {
        var result=JSON.createObjectNode();
        Operation.describe(bank,source,result);
        assertEquals(JSON.createArrayNode().add("batch"),result.get("capabilities"));
        var task=build();
        task.addToQueue();
        assertEquals("SammelUebSEPA1",task.getName());
        assertEquals("SF65cd0a70f8a94c759b46c9a6f66d2848",task.getExternalId());
        String prefix=task.getName()+".";
        var params=task.getLowlevelParams();
        String xml=params.getProperty(prefix+"sepapain");
        assertEquals("30.11",params.getProperty(prefix+"Total.value"));
        assertEquals("EUR",params.getProperty(prefix+"Total.curr"));
        for (String token:List.of("pain.001.001.09",task.getExternalId(),"SF13021bd615334fbdae6b7942d4d56cf7",
            "SFc3ecbcf8e8554382a37daeb7cc41b084","10.09","20.02","30.11","Beitrag &amp; Test",
            "Zweiter Test","<NbOfTxs>2</NbOfTxs>",DEBTOR,FIRST,SECOND)) assertTrue(xml.contains(token),token);
    }

    @Test void noBatchWithoutRightsTanVopReportSupportAndLimits() {
        for (String key:List.of("Params.VoPCheckPar1.ParVoPCheck.segcode","Params.VoPCheckPar1.ParVoPCheck.suppreports",
            "Params.PinTanPar1.ParPinTan.PinTanGV.segcode","Params.SammelUebSEPAPar1.ParSammelUebSEPA.maxnum")) {
            Object value=bpd.remove(key);
            assertThrows(Failure.class,this::build,key);
            bpd.put(key,value);
        }
        upd.setProperty("KInfo_2.AllowedGV_2.reqSigs","2");
        assertThrows(Failure.class,this::build);
        upd.setProperty("KInfo_2.AllowedGV_2.reqSigs","1");
        upd.setProperty("KInfo_2.AllowedGV_2.curr","EUR");
        upd.setProperty("KInfo_2.AllowedGV_2.value","30,10");
        assertThrows(Failure.class,this::build);
        upd.setProperty("KInfo_2.AllowedGV_2.value","30.11");
        assertDoesNotThrow(this::build);
        upd.setProperty("KInfo_2.AllowedGV_2.code","HKSAL");
        assertThrows(Failure.class,this::build);
    }

    @Test void noSilentSplitRescheduleOrPartialPayment() {
        for (String key:List.of("date","name","amount","iban","id","debtorIban","debtorName","debtorBic")) {
            var before=second.get(key);
            second.put(key,switch(key) {
                case "date" -> NOW.plusDays(1).toString();
                case "id" -> request.path("payments").get(0).path("id").textValue();
                case "amount" -> "0.00";
                default -> "";
            });
            assertThrows(Failure.class,this::build,key);
            second.set(key,before);
        }
        bpd.setProperty("Params.SammelUebSEPAPar1.ParSammelUebSEPA.maxnum","2");
        request.withArray("payments").add(second.deepCopy().put("id",UUID.randomUUID().toString()));
        assertThrows(Failure.class,this::build);
        request.withArray("payments").removeAll().add(second);
        assertThrows(Failure.class,this::build);
        assertTrue(out.toString().isBlank());
    }

    private BatchReport submit(GVMultiUebSEPA task) {
        task.addToQueue();
        task.vopApplied();
        task.tanApplied();
        var passport=(AbstractHBCIPassport)bank.getPassport();
        var check=new BatchReport(bank,task);
        dialog.confirmBatch(request.get("payments"),task);
        dialog.status(passport,STATUS_SEND_TASK,check);
        dialog.status(passport,STATUS_SEND_TASK,task);
        assertThrows(Failure.class,dialog::requireVerifiedBatch);
        return check;
    }

    @Test void protocolApprovalWithVopAndExactlyOneContinuation() {
        var task=(GVMultiUebSEPA)build();
        var passport=bank.getPassport();
        var check=submit(task);
        check.accept(FIRST,SECOND);
        dialog.status(passport,STATUS_SEND_TASK_DONE,check);
        var auth=check.nextAuthorization();
        assertInstanceOf(GVVoPAuth.class,auth);
        dialog.status(passport,STATUS_SEND_TASK,auth);
        dialog.status(passport,STATUS_SEND_TASK,task);
        assertDoesNotThrow(dialog::requireVerifiedBatch);
        assertThrows(Failure.class,()->dialog.status(passport,STATUS_SEND_TASK,task));
        assertEquals(2,out.toString().lines().count());
        assertTrue(out.toString().contains("Posten 2"));
    }

    @Test void incompleteAllMatchResponseStopsBeforeAuthorizationAndTan() {
        var task=(GVMultiUebSEPA)build();
        var check=submit(task);
        check.accept(FIRST,null);
        assertThrows(Failure.class,()->dialog.status(bank.getPassport(),STATUS_SEND_TASK_DONE,check));
        assertThrows(Failure.class,()->dialog.status(bank.getPassport(),STATUS_SEND_TASK,check.nextAuthorization()));
        assertThrows(Failure.class,()->dialog.callback(bank.getPassport(),NEED_PT_TAN,"",TYPE_TEXT,new StringBuffer()));
        assertEquals(1,out.toString().lines().count());
    }

    @Test void noTanOrSilentRepeatWithoutVerification() {
        var task=(GVMultiUebSEPA)build();
        var guard=new BatchVerification(request.get("payments"),task);
        assertThrows(Failure.class,()->guard.status(STATUS_SEND_TASK,task));
        var check=(GVVoP)bank.newJob("VoP");
        guard.status(STATUS_SEND_TASK,check);
        task.vopApplied();
        task.tanApplied();
        guard.status(STATUS_SEND_TASK,task);
        assertThrows(Failure.class,guard::guardTan);
        assertThrows(Failure.class,()->guard.status(STATUS_SEND_TASK,task));
        check.getJobResult().getJobStatus().addRetVal(new HBCIRetVal("3",null,null,"3091","",null));
        guard.status(STATUS_SEND_TASK_DONE,check);
        assertDoesNotThrow(guard::guardTan);
        assertDoesNotThrow(guard::finish);
        assertThrows(Failure.class,()->guard.status(STATUS_SEND_TASK,task));
    }
}
