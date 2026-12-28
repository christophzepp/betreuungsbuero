package de.betreuungsbuero.ebo;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.security.cert.X509Certificate;

/** Lokales CMS-Profil. Der Zertifikats-Pin muss unabhängig von der Nachricht feststehen. */
public final class VhnSignature {
    private VhnSignature() {}

    public static void verify(VhnContainer.UnverifiedVhn vhn, X509Certificate expectedSigner)
            throws GeneralSecurityException, IOException {
        if (expectedSigner == null || vhn == null || vhn.xml() == null || vhn.signature() == null ||
                vhn.xml().length == 0 || vhn.xml().length > VhnContainer.LIMIT ||
                vhn.signature().length == 0 || vhn.signature().length > VhnContainer.LIMIT) {
            throw new GeneralSecurityException("VHN-Daten oder vorgegebenes Signaturzertifikat fehlen.");
        }
        DetachedCms.verify(vhn.xml(), vhn.signature(), expectedSigner);
    }
}
