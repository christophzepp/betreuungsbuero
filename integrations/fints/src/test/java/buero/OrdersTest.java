package buero;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.*;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.*;
import org.kapott.hbci.GV.HBCIJob;
import org.kapott.hbci.GV_Result.GVRDauerList.Dauer;
import org.kapott.hbci.manager.HBCIHandler;
import org.kapott.hbci.manager.HBCIUtils;
import org.kapott.hbci.structures.Konto;
import org.kapott.hbci.status.HBCIMsgStatus;
import org.kapott.hbci.status.HBCIRetVal;
import org.kapott.hbci.structures.Value;
import static buero.Main.*;
import static org.junit.jupiter.api.Assertions.*;

class OrdersTest {
    private static final String IBAN="DE89370400440532013000", TARGET="DE12500105170648489890";
    private static final LocalDate NOW=LocalDate.of(2028,1,1);
    private final ObjectNode request=JSON.createObjectNode().put("action","transfer").put("productId","offline")
        .put("version","0.8").put("blz","37040044").put("userId","synthetic").put("pin","fixture-only");
    private final Konto source=new Konto();
    private final Dauer original=new Dauer();
    private HBCIHandler bank;

    @BeforeEach void setup() {
        HBCIUtils.init(parameters(request),new Dialog(new BufferedReader(new StringReader("")),System.out));
        var passport=passport(request,"bank.invalid/test");
        // Lazy handler with synthetic BPD. Only queue construction is tested, never execute().
        var bpd=new Properties();
        bpd.setProperty("BPA.numgva","1");
        Map.of("UebSEPA","HICCSS","TermUebSEPA","HICSES","DauerSEPAList","HICDBS","DauerSEPANew","HICDES",
            "DauerSEPAEdit","HICDNS","DauerSEPADel","HICDLS").forEach((name,code)->{
            String prefix="Params."+name+"Par1.";
            bpd.setProperty(prefix+"SegHead.code",code);
            bpd.setProperty(prefix+"Par"+name+".suppformats","urn:iso:std:iso:20022:tech:xsd:pain.001.001.09");
        });
        passport.setBPD(bpd);
        passport.setUPD(new Properties());
        bank=new HBCIHandler("300",passport,true);
        source.iban=IBAN;
        source.bic="COBADEFFXXX";
        source.curr="EUR";
        source.name="Testkonto";
        request.putObject("payment").put("date",NOW.toString()).put("amount","10.09").put("name","Testziel")
            .put("iban",TARGET).put("bic","INGDDEFFXXX").put("purpose","Beitrag & Test")
            .put("debtorIban",IBAN).put("debtorName",source.name).put("id","13021bd6-1533-4fbd-ae6b-7942d4d56cf7");
        request.putObject("schedule").put("first","2028-02-01").put("last","").put("unit","M")
            .put("interval",2).put("day",1);
        original.my=source;
        original.other=new Konto();
        original.other.name="Testziel";
        original.other.iban=TARGET;
        original.other.bic="INGDDEFFXXX";
        original.orderid="bank-123";
        original.value=new Value("12.34","EUR");
        original.firstdate=java.sql.Date.valueOf("2027-01-03");
        original.timeunit="M";
        original.turnus=1;
        original.execday=3;
        original.can_change=original.can_delete=true;
        original.addUsage(null);
    }
    @AfterEach void close() {
        if (bank!=null) bank.close();
        HBCIUtils.done();
    }
    private HBCIJob enqueue(String action) {
        request.put("action",action);
        HBCIJob job=Orders.build(bank,source,request,Set.of("edit","delete").contains(action)?original:null,NOW);
        job.addToQueue();
        return job;
    }
    private String param(HBCIJob job, String field) {
        return job.getLowlevelParams().getProperty(job.getName()+"."+field);
    }
    @Test void transferGeneratesValidPainWithExactAmountAndReference() {
        HBCIJob job=enqueue("transfer");
        assertEquals("UebSEPA1",job.getName());
        String xml=param(job,"sepapain");
        assertTrue(xml.contains("pain.001.001.09"));
        assertTrue(xml.contains("SF13021bd615334fbdae6b7942d4d56cf7"));
        assertTrue(xml.contains("10.09"));
        assertTrue(xml.contains("Beitrag &amp; Test"));
        assertTrue(xml.contains(IBAN));
        assertTrue(xml.contains(TARGET));
    }
    @Test void futureDateNeverFallsBackToImmediate() {
        ((ObjectNode)request.path("payment")).put("date","2028-06-03");
        HBCIJob job=enqueue("transfer");
        assertEquals("TermUebSEPA1",job.getName());
        assertTrue(param(job,"sepapain").contains("2028-06-03"));
    }
    @Test void creationCarriesActualBankSchedule() {
        HBCIJob job=enqueue("create");
        assertEquals("DauerSEPANew1",job.getName());
        assertEquals("2028-02-01",param(job,"DauerDetails.firstdate"));
        assertEquals("M",param(job,"DauerDetails.timeunit"));
        assertEquals("2",param(job,"DauerDetails.turnus"));
        assertEquals("1",param(job,"DauerDetails.execday"));
    }
    @Test void editUpdatesExactlyOneExistingOrder() {
        HBCIJob job=enqueue("edit");
        assertEquals("DauerSEPAEdit1",job.getName());
        assertEquals("bank-123",param(job,"orderid"));
        assertTrue(param(job,"sepapain").contains("10.09"));
    }
    @Test void deleteUsesOnlyCurrentBankRecord() {
        request.remove("payment");
        request.remove("schedule");
        HBCIJob job=enqueue("delete");
        assertEquals("DauerSEPADel1",job.getName());
        assertEquals("bank-123",param(job,"orderid"));
        assertEquals("2027-01-03",param(job,"DauerDetails.firstdate"));
        assertTrue(param(job,"sepapain").contains("12.34"));
    }
    @Test void staleOrAmbiguousOrderAndMissingPermissionAreRejected() {
        ObjectNode expected=Orders.standing(source,original);
        assertEquals("",expected.path("purpose").asText());
        Dauer[] rows={original};
        assertSame(original,Orders.verify(source,rows,expected,false));
        assertThrows(Failure.class,()->Orders.verify(source,new Dauer[]{original,original},expected,false));
        original.can_delete=false;
        assertThrows(Failure.class,()->Orders.verify(source,rows,expected,true));
        original.value=new Value("12.35","EUR");
        assertThrows(Failure.class,()->Orders.verify(source,rows,expected,false));
    }
    @Test void unresolvedLastResponseCannotFinalizeAWrite() {
        var status=new HBCIMsgStatus();
        status.globStatus.addRetVal(new HBCIRetVal(null,null,null,"0010","",null));
        assertDoesNotThrow(()->Orders.requireAcknowledgement(status));
        status.segStatus.addRetVal(new HBCIRetVal("3",null,null,"3956","",null));
        assertThrows(Failure.class,()->Orders.requireAcknowledgement(status));
        var exception=new HBCIMsgStatus();
        exception.segStatus.addRetVal(new HBCIRetVal("3",null,null,"3091","",null));
        assertThrows(Failure.class,()->Orders.requireAcknowledgement(exception));
        exception.segStatus.addRetVal(new HBCIRetVal("4",null,null,"3076","",null));
        assertDoesNotThrow(()->Orders.requireAcknowledgement(exception));
    }
    @Test void accountScopeAndBankPermissions() {
        source.allowedGVs=List.of("HKCDB");
        assertThrows(Failure.class,()->enqueue("transfer"));
        source.allowedGVs=null;
        ((ObjectNode)request.path("payment")).put("debtorIban",TARGET);
        assertThrows(Failure.class,()->enqueue("transfer"));
    }
    @Test void availableFunctionsMatchAccountPermissionsAndStatementMethod() {
        var bpd=bank.getPassport().getBPD();
        bpd.setProperty("Params.KUmsZeitPar7.SegHead.code","HIKAZS");
        bpd.setProperty("Params.KUmsZeitPar7.ParKUmsZeit.timerange","30");
        bpd.setProperty("Params.KUmsZeitCamtPar1.SegHead.code","HICAZS");
        bpd.setProperty("Params.KUmsZeitCamtPar1.ParKUmsZeitCamt.timerange","365");
        bpd.setProperty("Params.UebSEPAPar1.minsigs","2");
        source.allowedGVs=List.of("HKCAZ","HKKAZ","HKCCS","HKCDB","HKCCM");
        var result=JSON.createObjectNode();
        assertEquals(Operation.CAMT,Operation.describe(bank,source,result));
        assertEquals(JSON.createArrayNode().add("sync").add("list"),result.get("capabilities"));
        assertEquals(365,result.path("retentionDays").intValue());
        source.allowedGVs=List.of("HKKAZ");
        assertEquals(Operation.MT940,Operation.describe(bank,source,result));
        assertEquals(30,result.path("retentionDays").intValue());
        assertThrows(Failure.class,()->Operation.CAMT.prepare(bank,source));
    }
}
