package de.betreuungsbuero.ebo;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.security.cert.X509Certificate;
import org.bouncycastle.asn1.ASN1Primitive;
import org.bouncycastle.asn1.cms.CMSObjectIdentifiers;
import org.bouncycastle.asn1.cms.ContentInfo;
import org.bouncycastle.asn1.nist.NISTObjectIdentifiers;
import org.bouncycastle.asn1.pkcs.PKCSObjectIdentifiers;
import org.bouncycastle.cert.jcajce.JcaX509CertificateHolder;
import org.bouncycastle.cms.CMSException;
import org.bouncycastle.cms.CMSProcessableByteArray;
import org.bouncycastle.cms.CMSSignedData;
import org.bouncycastle.cms.jcajce.JcaSimpleSignerInfoVerifierBuilder;
import org.bouncycastle.operator.OperatorCreationException;

/** Gemeinsames eingeschränktes CMS-Profil. Der Aufrufer trennt die Signiererrollen und begrenzt die Eingaben. */
final class DetachedCms {
    private DetachedCms() {}

    static byte[] verify(byte[] data, byte[] signature, X509Certificate expectedSigner)
            throws GeneralSecurityException, IOException {
        expectedSigner.checkValidity();
        boolean[] usage = expectedSigner.getKeyUsage();
        if (usage != null && !usage[0] && !usage[1]) throw new GeneralSecurityException("Unzulässige Schlüsselnutzung.");
        try {
            var info = ContentInfo.getInstance(ASN1Primitive.fromByteArray(signature));
            if (!CMSObjectIdentifiers.signedData.equals(info.getContentType())) {
                throw new GeneralSecurityException("CMS SignedData erforderlich.");
            }
            var detached = new CMSSignedData(info);
            if (!detached.isDetachedSignature() || !CMSObjectIdentifiers.data.getId().equals(detached.getSignedContentTypeOID())) {
                throw new GeneralSecurityException("Abgesetzte CMS-Signatur erforderlich.");
            }
            var cms = new CMSSignedData(new CMSProcessableByteArray(data), info);
            var signers = cms.getSignerInfos().getSigners();
            if (signers.size() != 1) throw new GeneralSecurityException("Genau ein CMS-Signierer erforderlich.");
            var signer = signers.iterator().next();
            if (!signer.getSID().match(new JcaX509CertificateHolder(expectedSigner)) ||
                    !NISTObjectIdentifiers.id_sha256.getId().equals(signer.getDigestAlgOID()) ||
                    !(PKCSObjectIdentifiers.rsaEncryption.getId().equals(signer.getEncryptionAlgOID()) ||
                      PKCSObjectIdentifiers.sha256WithRSAEncryption.getId().equals(signer.getEncryptionAlgOID())) ||
                    !signer.verify(new JcaSimpleSignerInfoVerifierBuilder().build(expectedSigner))) {
                throw new GeneralSecurityException("CMS-Signatur stimmt nicht mit dem Zertifikat überein.");
            }
            return signer.getContentDigest();
        } catch (CMSException | OperatorCreationException | RuntimeException ex) {
            throw new GeneralSecurityException("Ungültige CMS-Signatur.", ex);
        }
    }
}
