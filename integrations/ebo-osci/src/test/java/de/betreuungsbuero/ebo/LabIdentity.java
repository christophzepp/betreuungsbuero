package de.betreuungsbuero.ebo;

import de.osci.osci12.samples.impl.crypto.PKCS12Decrypter;
import de.osci.osci12.samples.impl.crypto.PKCS12Signer;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.cert.Certificate;
import java.time.Instant;
import java.util.Arrays;
import java.util.Date;
import java.util.UUID;
import javax.security.auth.x500.X500Principal;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;

/** Nur im LAB. Das kurzlebige Testzertifikat wird lokal erzeugt und niemals auf Platte geschrieben. */
record LabIdentity(PKCS12Decrypter decrypt, PKCS12Signer sign, PrivateKey key) {
    private static final SecureRandom RANDOM = new SecureRandom();

    static LabIdentity create(String role) throws Exception {
        var generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(3072, RANDOM);
        var pair = generator.generateKeyPair();
        var name = new X500Principal("CN=OSCI-LAB-TEST-" + role);
        var now = Instant.now();
        var builder = new JcaX509v3CertificateBuilder(name, new BigInteger(128, RANDOM).add(BigInteger.ONE),
            Date.from(now.minusSeconds(60)), Date.from(now.plusSeconds(86400)), name, pair.getPublic());
        var signer = new JcaContentSignerBuilder("SHA256withRSA").build(pair.getPrivate());
        var cert = new JcaX509CertificateConverter().getCertificate(builder.build(signer));
        var store = KeyStore.getInstance("PKCS12");
        String pin = UUID.randomUUID().toString();
        store.load(null, null);
        store.setKeyEntry("offline", pair.getPrivate(), pin.toCharArray(), new Certificate[]{cert});
        var out = new ByteArrayOutputStream();
        store.store(out, pin.toCharArray());
        byte[] encoded = out.toByteArray();
        try {
            return new LabIdentity(new PKCS12Decrypter(new ByteArrayInputStream(encoded), pin),
                new PKCS12Signer(new ByteArrayInputStream(encoded), pin, true), pair.getPrivate());
        } finally {
            Arrays.fill(encoded, (byte) 0);
        }
    }
}
