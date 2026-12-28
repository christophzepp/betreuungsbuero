package de.betreuungsbuero.ebo;

import de.osci.osci12.OSCIException;
import de.osci.osci12.extinterfaces.crypto.Decrypter;
import de.osci.osci12.messagetypes.OSCIMessage;
import de.osci.osci12.messagetypes.StoredMessage;
import java.io.IOException;
import java.io.InputStream;
import java.security.GeneralSecurityException;
import java.security.cert.X509Certificate;
import java.util.Date;
import java.util.Map;
import org.xml.sax.SAXException;

/** Prüfung eines archivierten inneren Zustellungsauftrags. Keine Abholung beim Intermediär. */
public final class OsciDelivery {
    private OsciDelivery() {}

    /** Zertifikate aus unabhängiger Quelle. Null als Autor bedeutet, dass keine Inhaltsdatensignatur vorliegt. */
    public record Pins(X509Certificate originator, X509Certificate addressee,
                       X509Certificate author, X509Certificate vhnSigner) {}

    /** Nur technische Prüfdaten. Die SAFE-Identität und der sichere Übermittlungsweg sind offen. */
    public record Checked(String messageId, Pins certificates, X509Certificate reader, Map<String, byte[]> documents) {}

    public static Checked open(InputStream archive, Pins pins, Decrypter reader)
            throws IOException, GeneralSecurityException, OSCIException, SAXException {
        if (pins == null || pins.originator == null || pins.addressee == null || pins.vhnSigner == null || reader == null) {
            throw new GeneralSecurityException("Unvollständige Angaben für die Empfängerprüfung.");
        }
        pins.originator.checkValidity();
        pins.addressee.checkValidity();
        if (pins.author != null) pins.author.checkValidity();
        reader.getCertificate().checkValidity();
        var message = StoredMessage.loadMessageCheckingSignature(archive);
        if (message.getMessageType() != OSCIMessage.STORE_DELIVERY || !message.isSigned() ||
                message.hasWeakSignature(new Date()) || message.getMessageId() == null || message.getMessageId().isBlank() ||
                message.getOriginator() == null || !pins.originator.equals(message.getOriginator().getSignatureCertificate()) ||
                message.getAddressee() == null || !pins.addressee.equals(message.getAddressee().getCipherCertificate())) {
            throw new GeneralSecurityException("Auftrag, Absender oder Adressat stimmen nicht überein.");
        }
        if (message.getContentContainer().length != 1 || message.getEncryptedData().length != 1) {
            throw new IOException("Genau ein VHN- und ein verschlüsselter Projektcontainer erforderlich.");
        }
        var project = OsciProject.decrypt(message.getEncryptedData()[0], reader, pins.author);
        var vhn = VhnContainer.read(message.getContentContainer()[0], project);
        VhnSignature.verify(vhn, pins.vhnSigner);
        return new Checked(message.getMessageId(), pins, reader.getCertificate(), project);
    }
}
