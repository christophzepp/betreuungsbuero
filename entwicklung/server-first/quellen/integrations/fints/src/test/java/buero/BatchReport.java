package buero;

import java.util.Properties;
import org.kapott.hbci.GV.GVVoP;
import org.kapott.hbci.GV.HBCIJobImpl;
import org.kapott.hbci.dialog.DialogContext;
import org.kapott.hbci.manager.HBCIDialog;
import org.kapott.hbci.manager.HBCIHandler;
import org.kapott.hbci.manager.HBCIKernelImpl;
import org.kapott.hbci.passport.HBCIPassportInternal;
import org.kapott.hbci.status.HBCIMsgStatus;

/** Feed a synthetic HIVPP into HBCI4Java's own payment status parser and authorization queue. */
final class BatchReport extends GVVoP {
    private static final String SCHEMA="urn:iso:std:iso:20022:tech:xsd:pain.002.001.10";
    private final HBCIDialog dialog;

    BatchReport(HBCIHandler bank, HBCIJobImpl<?> task) {
        super(bank);
        dialog=new HBCIDialog(bank);
        var context=DialogContext.create((HBCIKernelImpl)bank.getKernel(),(HBCIPassportInternal)bank.getPassport());
        context.setDialog(dialog);
        setDialogContext(context);
        setTask(task);
    }

    void accept(String first, String second) {
        var data=new Properties();
        data.setProperty("GV.SegHead.code","HIVPP");
        data.setProperty("GV.vopid","synthetic-vop");
        data.setProperty("GV.reportdesc",SCHEMA);
        data.setProperty("GV.report","<Document xmlns=\""+SCHEMA+"\"><CstmrPmtStsRpt><OrgnlPmtInfAndSts>"+
            entry(first,"RCVC")+(second==null?"":entry(second,"RVMC"))+
            "</OrgnlPmtInfAndSts></CstmrPmtStsRpt></Document>");
        var status=new HBCIMsgStatus();
        status.setData(data);
        extractResults(status,"GV",0);
    }

    private static String entry(String iban,String code) {
        return "<TxInfAndSts><TxSts>"+code+"</TxSts><OrgnlTxRef><CdtrAcct><Id><IBAN>"+iban+
            "</IBAN></Id></CdtrAcct></OrgnlTxRef></TxInfAndSts>";
    }

    HBCIJobImpl<?> nextAuthorization() {
        return dialog.getMessageQueue().poll().getTasks().getFirst();
    }
}
