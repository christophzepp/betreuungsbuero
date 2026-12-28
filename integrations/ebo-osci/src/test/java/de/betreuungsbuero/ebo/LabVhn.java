package de.betreuungsbuero.ebo;

import java.security.MessageDigest;
import java.util.Base64;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Ausschließlich synthetischer Testinhalt. Kein sicherer Übermittlungsweg. */
final class LabVhn {
    private LabVhn() {}

    static byte[] testXml(Iterable<byte[]> files, String algorithm) throws Exception {
        var documents = new StringBuilder();
        var digest = MessageDigest.getInstance(algorithm);
        for (byte[] bytes : files) {
            documents.append("<Dokument Algorithm=\"").append(algorithm.replace("-", ""))
                .append("\"><Hashwert>").append(Base64.getEncoder().encodeToString(digest.digest(bytes)))
                .append("</Hashwert></Dokument>");
        }
        return """
            <VHN Version="2.0">
              <Fachlich>
                <Absender>
                  <Nutzer_ID>OFFLINE-TEST</Nutzer_ID><Name>TEST</Name>
                  <Strasse>Test</Strasse><Hausnummer>0</Hausnummer><Postleitzahl>00000</Postleitzahl>
                  <Ort>Test</Ort><Bundesland>Test</Bundesland><Land>Test</Land>
                </Absender>
                <EGVP_Rollenwerte>TEST</EGVP_Rollenwerte>
                <Sicherer_Uebermittlungsweg>nein</Sicherer_Uebermittlungsweg>
                %s
              </Fachlich>
              <Technisch>
                <HerstellerInformation>
                  <Name_des_Produkts_und_Softwareversion>OFFLINE-TEST</Name_des_Produkts_und_Softwareversion>
                  <Hersteller_des_Produkts>TEST</Hersteller_des_Produkts>
                  <Registrierungs_ID>KEINE REGISTRIERUNG</Registrierungs_ID>
                </HerstellerInformation>
              </Technisch>
            </VHN>
            """.formatted(documents).getBytes(UTF_8);
    }
}
