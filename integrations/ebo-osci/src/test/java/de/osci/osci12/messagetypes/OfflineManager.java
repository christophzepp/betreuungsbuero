package de.osci.osci12.messagetypes;

import de.osci.osci12.common.DialogHandler;
import de.osci.osci12.messageparts.MessagePartsFactory;
import de.osci.osci12.messageparts.ProcessCardBundle;
import de.osci.osci12.messageparts.Timestamp;
import de.osci.osci12.roles.Intermed;
import de.osci.osci12.roles.Originator;
import java.io.ByteArrayOutputStream;
import java.io.ByteArrayInputStream;
import java.security.GeneralSecurityException;
import java.security.cert.X509Certificate;
import java.time.Instant;

/** Nur im Testklassenpfad. Die Antwortkonstruktoren der Bibliothek sind paketintern. */
public final class OfflineManager {
    private OfflineManager() {}

    public static byte[] receive(byte[] signedOrder, X509Certificate expectedSender,
                                 Intermed manager, Instant creation) throws Exception {
        var order = StoredMessage.loadMessageCheckingSignature(new ByteArrayInputStream(signedOrder));
        if (order.getMessageType() != OSCIMessage.STORE_DELIVERY || !order.isSigned() ||
                !expectedSender.equals(order.getOriginator().getSignatureCertificate())) {
            throw new GeneralSecurityException("Unerwarteter Zustellungsauftrag.");
        }
        return reply(order.getOriginator(), manager, order.getMessageId(), creation, null, false, true, "0800",
            order.getDialogHandler().getControlblock().getChallenge());
    }

    public static byte[] reply(Originator sender, Intermed manager, String id,
                               Instant creation, Instant reception, boolean fetch,
                               boolean signed, String feedback) throws Exception {
        return reply(sender, manager, id, creation, reception, fetch, signed, feedback, "T0ZGTElORQ==");
    }

    private static byte[] reply(Originator sender, Intermed manager, String id,
                                Instant creation, Instant reception, boolean fetch,
                                boolean signed, String feedback, String challenge) throws Exception {
        var dialog = new DialogHandler(sender, manager, null);
        var control = dialog.getControlblock();
        control.setConversationID("offline-test");
        control.setSequenceNumber(1);
        var bundle = MessagePartsFactory.createProcessCardBundle("ProcessCardBundle", id,
            (reception == null ? creation : reception).toString(),
            new Timestamp(Timestamp.PROCESS_CARD_CREATION, null, creation.toString()), null,
            reception == null ? null : new Timestamp(Timestamp.PROCESS_CARD_RECEPTION, null, reception.toString()),
            null, null);
        OSCIResponseTo response;
        if (fetch) {
            var result = new ResponseToFetchProcessCard(dialog);
            result.processCardBundles = new ProcessCardBundle[] { bundle };
            response = result;
        } else {
            var result = new ResponseToStoreDelivery(dialog);
            result.processCardBundle = bundle;
            response = result;
        }
        control.setResponse(challenge);
        response.setFeedback(new String[]{feedback});
        if (signed) response.sign();
        var out = new ByteArrayOutputStream();
        StoredMessage.storeMessage(response, out);
        return out.toByteArray();
    }
}
