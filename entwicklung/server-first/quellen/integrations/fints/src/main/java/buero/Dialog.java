package buero;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.BufferedReader;
import java.io.PrintStream;
import java.math.BigDecimal;
import java.util.*;
import org.kapott.hbci.GV.HBCIJob;
import org.kapott.hbci.GV_Result.GVRVoP.VoPResult;
import org.kapott.hbci.GV_Result.GVRVoP.VoPResultItem;
import org.kapott.hbci.GV_Result.GVRVoP.VoPStatus;
import org.kapott.hbci.callback.AbstractHBCICallback;
import org.kapott.hbci.manager.MatrixCode;
import org.kapott.hbci.manager.QRCode;
import org.kapott.hbci.passport.AbstractHBCIPassport;
import org.kapott.hbci.passport.HBCIPassport;
import static buero.Main.*;

final class Dialog extends AbstractHBCICallback {
    private final BufferedReader input;
    private final PrintStream out;
    private JsonNode payment;
    private String medium;
    private boolean sent;
    private BatchVerification batch;
    String failure;

    Dialog(BufferedReader input, PrintStream out) {
        this.input = input;
        this.out = out;
    }
    @Override public void log(String msg, int level, Date date, StackTraceElement trace) {}
    @Override public void status(HBCIPassport passport, int tag, Object[] data) {
        if (batch==null || tag!=STATUS_SEND_TASK && tag!=STATUS_SEND_TASK_DONE) return;
        if (failure!=null) throw fail(failure);
        try { batch.status(tag,(HBCIJob)data[0]); }
        catch (RuntimeException e) {
            failure=e instanceof Failure f ? f.code:"failed";
            throw fail(failure);
        }
    }

    private static ObjectNode prompt(String kind, String message) {
        return JSON.createObjectNode().put("type","challenge").put("kind",kind).put("message",str(message));
    }
    private String ask(ObjectNode challenge) {
        if (failure!=null) throw fail(failure);
        send(out,challenge);
        JsonNode response = read(input);
        if (response.size()!=1) throw fail("rejected");
        return field(response,"answer");
    }
    private void approve(String kind, String message) {
        if (!"yes".equals(ask(prompt(kind,message)))) throw fail("rejected");
    }

    // The calling server records an irreversible claim before acknowledging this boundary.
    void confirmWrite(JsonNode target) {
        if (sent) throw fail("rejected");
        approve("send",target!=null && target.isArray() ?
            "Sammelauftrag mit "+target.size()+" Zahlungen jetzt verbindlich an die Bank übermitteln?" :
            "Auftrag jetzt verbindlich an die Bank übermitteln?");
        payment=target;
        sent=true;
    }

    void confirmBatch(JsonNode targets, HBCIJob task) {
        confirmWrite(targets);
        batch=new BatchVerification(targets,task);
    }

    void requireVerifiedBatch() { batch.finish(); }

    @Override public void callback(HBCIPassport passport, int reason, String msg, int type, StringBuffer data) {
        if (failure!=null) throw fail(failure);
        try {
            if (batch!=null && (reason==NEED_PT_TAN || reason==NEED_PT_PHOTOTAN || reason==NEED_PT_QRTAN ||
                reason==NEED_PT_DECOUPLED || reason==NEED_PT_DECOUPLED_RETRY)) batch.guardTan();
            switch (reason) {
                case NEED_CONNECTION, CLOSE_CONNECTION, HAVE_INST_MSG, USERID_CHANGED -> { }
                case WRONG_PIN, NEED_PT_PIN -> throw fail("auth"); // PIN supplied exactly once
                case NEED_PT_SECMECH -> replace(data,choose(data.toString(),true));
                case NEED_PT_TANMEDIA -> replace(data,choose(data.toString(),false));
                case NEED_PT_DECOUPLED -> approve("push",msg);
                case NEED_PT_DECOUPLED_RETRY -> approve("push","Die Bank wartet noch auf die Freigabe. Status erneut abrufen?");
                case NEED_PT_TAN, NEED_PT_PHOTOTAN, NEED_PT_QRTAN -> replace(data,tan(reason,msg,data.toString()));
                case HAVE_VOP_RESULT -> {
                    Object result = ((AbstractHBCIPassport)passport).getPersistentData(AbstractHBCIPassport.KEY_VOP_RESULT);
                    if (!(result instanceof VoPResult vop) || !sent || payment==null) throw fail("failed");
                    if (batch==null) approve("vop",verification(vop,payment));
                    else batch.approve(vop,((AbstractHBCIPassport)passport).getPersistentData(
                        AbstractHBCIPassport.KEY_EXTERNAL_ID),message->approve("vop",message));
                    replace(data,"true");
                }
                default -> throw fail("failed");
            }
        } catch (Exception e) {
            // HBCI4Java may wrap a callback failure or try further dialog steps.
            failure = e instanceof Main.Failure f ? f.code : "failed";
            throw fail(failure);
        }
    }

    private static void replace(StringBuffer b, String value) { b.replace(0,b.length(),value); }

    private String choose(String data, boolean method) {
        ObjectNode request = method ? prompt("method","TAN-Verfahren auswählen")
                                    : prompt("medium","Bezeichnung des TAN-Mediums bei der Bank");
        ArrayNode options = request.putArray("options");
        Set<String> valid = new HashSet<>();
        for (String item:data.split("\\|")) {
            if (item.isBlank()) continue;
            int colon = method ? item.indexOf(':') : -1;
            String value = colon<0 ? item : item.substring(0,colon);
            if (method && !value.matches("[0-9]{3}")) throw fail("unsupported");
            if (valid.add(value)) options.addObject().put("value",value).put("label",item.substring(colon+1));
        }
        if (method && valid.isEmpty()) throw fail("unsupported");
        if (!method && medium!=null && (valid.isEmpty() || valid.contains(medium))) return medium;
        String answer = ask(request);
        if (valid.isEmpty() ? answer.length()>32 : !valid.contains(answer)) throw fail("rejected");
        if (!method) medium=answer;
        return answer;
    }

    private String tan(int reason, String message, String data) throws Exception {
        ObjectNode request=prompt("tan",message);
        if (reason==NEED_PT_QRTAN) {
            QRCode qr=new QRCode(data,message);
            request.put("message",str(qr.getMessage())).put("image",image(qr.getImage()));
        } else if (reason==NEED_PT_PHOTOTAN) {
            request.put("image",image(new MatrixCode(data).getImage()));
        } else if (!data.isBlank()) {
            request.put("flicker",data).put("image",image(OpticalTan.encode(data)));
        }
        String answer=ask(request);
        if (!answer.matches("[a-zA-Z0-9]{1,64}")) throw fail("rejected");
        return answer;
    }

    static String image(byte[] bytes) {
        if (bytes==null || bytes.length<8 || bytes.length>740000) throw fail("unsupported");
        String mime;
        if (bytes[0]==(byte)137 && bytes[1]==80 && bytes[2]==78 && bytes[3]==71) mime="png";
        else if (bytes[0]==(byte)255 && bytes[1]==(byte)216 && bytes[2]==(byte)255) mime="jpeg";
        else if (bytes[0]==71 && bytes[1]==73 && bytes[2]==70) mime="gif";
        else throw fail("unsupported");
        return "data:image/"+mime+";base64,"+Base64.getEncoder().encodeToString(bytes);
    }

    static String verification(VoPResult result, JsonNode target) {
        if (result.getItems().size()!=1 || str(result.getVopId()).isBlank()) throw fail("failed");
        VoPResultItem item=result.getItems().getFirst();
        if (item.getStatus()==null || item.getStatus()==VoPStatus.PENDING ||
            !field(target,"iban").equals(item.getIban()) ||
            item.getAmount()!=null && item.getAmount().compareTo(new BigDecimal(field(target,"amount")))!=0)
            throw fail("failed");
        StringJoiner message=new StringJoiner("\n");
        message.add("Empfängerprüfung – "+item.getStatus().getDescription());
        message.add(field(target,"name")+" · "+item.getIban());
        if (!str(item.getName()).isBlank()) message.add("Name laut Bank · "+item.getName());
        if (!str(item.getText()).isBlank()) message.add(item.getText());
        if (!str(result.getText()).isBlank()) message.add(result.getText());
        return message.add("Bei Fortsetzung kann das Geld an eine andere Person gehen. Trotzdem freigeben?").toString();
    }
}
