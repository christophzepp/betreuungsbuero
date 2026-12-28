package de.betreuungsbuero.ebo;

import de.osci.osci12.OSCIException;
import de.osci.osci12.common.Constants;
import de.osci.osci12.extinterfaces.crypto.Decrypter;
import de.osci.osci12.messageparts.Attachment;
import de.osci.osci12.messageparts.Content;
import de.osci.osci12.messageparts.ContentContainer;
import de.osci.osci12.messageparts.EncryptedDataOSCI;
import de.osci.osci12.roles.Reader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.security.NoSuchAlgorithmException;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Map;
import org.xml.sax.SAXException;

/** Innere OSCI-Nutzdaten des lokalen Profils für XJustiz 0005005 und 0005006. Kein Transport. */
public final class OsciProject {
    private static final String ID = "project_coco";
    private static final String CIPHER = Constants.SYMMETRIC_CIPHER_ALGORITHM_AES256_GCM;
    private static final String KEY = Constants.ASYMMETRIC_CIPHER_ALGORITHM_RSA_OAEP;

    private OsciProject() {}

    /** Das aufrufende System muss Identität, Vertrauenskette und SAFE-Zuordnung vorab prüfen. */
    public static EncryptedDataOSCI encrypt(Map<String, byte[]> documents, X509Certificate recipient)
            throws IOException, OSCIException, NoSuchAlgorithmException, CertificateException, SAXException {
        recipient.checkValidity();
        var encrypted = new EncryptedDataOSCI(CIPHER, pack(documents));
        encrypted.encrypt(new Reader(recipient), KEY);
        return encrypted;
    }

    static ContentContainer pack(Map<String, byte[]> documents)
            throws IOException, OSCIException, NoSuchAlgorithmException, SAXException {
        var project = new ContentContainer();
        project.setRefID(ID);
        for (var entry : ProjectFiles.checkedCopy(documents).entrySet()) {
            var attachment = new Attachment(new ByteArrayInputStream(entry.getValue()), entry.getKey(), CIPHER);
            if (!attachment.isEncrypted()) throw new IOException("Anlage wurde nicht verschlüsselt.");
            project.addContent(new Content(attachment));
        }
        return project;
    }

    static void requireAttachmentsOnly(ContentContainer container) throws IOException {
        if (container.getEncryptedData().length != 0) throw new IOException("Verschachtelter Container.");
        for (var content : container.getContents()) {
            if (content.getContentType() != Content.ATTACHMENT_REFERENCE || content.getAttachment() == null) {
                throw new IOException("Freitext oder verschachtelter Inhalt.");
            }
        }
    }

    /** Erwartet den aus einer geprüften Nachricht eingelesenen Inhaltscontainer samt MIME-Anlagen. */
    public static Map<String, byte[]> decrypt(EncryptedDataOSCI encrypted, Decrypter recipient)
            throws IOException, OSCIException, NoSuchAlgorithmException, SAXException {
        return decrypt(encrypted, recipient, null);
    }

    /** Eine eventuell vorhandene Autorensignatur nur mit vorgegebenem Zertifikat akzeptieren. */
    static Map<String, byte[]> decrypt(EncryptedDataOSCI encrypted, Decrypter recipient, X509Certificate author)
            throws IOException, OSCIException, NoSuchAlgorithmException, SAXException {
        var reader = new Reader(recipient);
        var readers = encrypted.getReaders();
        if (readers.length != 1 || !reader.getCipherCertificate().equals(readers[0].getCipherCertificate())) {
            throw new IOException("Unerwartete Leser des Projektcontainers.");
        }
        if (!CIPHER.equals(encrypted.getSymEncryptionMethod()) ||
            !KEY.equals(encrypted.getAsymEncryptionAlgorithm(reader))) {
            throw new IOException("Unerwartete Verschlüsselung des Inhaltscontainers.");
        }
        var project = encrypted.decrypt(reader);
        requireAttachmentsOnly(project);
        var signers = project.getSigners();
        if (signers.length != (author == null ? 0 : 1)) {
            throw new IOException("Unerwartete Anzahl von Autorensignaturen.");
        }
        if (author != null && (!author.equals(signers[0].getSignatureCertificate()) ||
                !project.checkAllSignatures() || project.hasWeakSignature(signers[0], new java.util.Date()))) {
            throw new IOException("Unerwartete oder ungültige Autorensignatur.");
        }
        var attachments = project.getAttachments();
        if (!ID.equals(project.getRefID()) || attachments == null || project.getContents().length != attachments.length) {
            throw new IOException("Unerwarteter Aufbau des Inhaltscontainers.");
        }
        var files = new ProjectFiles();
        for (var attachment : attachments) {
            if (!attachment.isEncrypted() || !CIPHER.equals(attachment.getSymmetricCipherAlgorithm())) {
                throw new IOException("Unerwartete Verschlüsselung einer Anlage.");
            }
            try (var stream = attachment.getStream()) {
                files.add(attachment.getRefID(), stream);
            }
        }
        return files.finish();
    }
}
