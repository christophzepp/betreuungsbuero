package de.betreuungsbuero.ebo;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.*;

class ProjectFormatTest {
    private static byte[] xml(boolean basis, String content) {
        String type = basis ? "nachricht.gds.basisnachricht.0005006" :
            "nachricht.gds.uebermittlungSchriftgutobjekte.0005005";
        return ("<" + type + " xmlns=\"http://www.xjustiz.de\">" + content + "</" + type + ">").getBytes(UTF_8);
    }

    static Map<String, byte[]> basis() {
        return Map.of(ProjectFiles.XJUSTIZ, xml(true, ""));
    }

    static Map<String, byte[]> signedFiles() {
        var files = new LinkedHashMap<String, byte[]>();
        var body = new StringBuilder("<schriftgutobjekte>");
        for (String file : new String[]{"01_Plan.pdf", "02_Bild.tif", "03_Bild.TIFF"}) {
            files.put(file, "Synthetische Daten".getBytes(UTF_8));
            body.append("""
                <dokument><xjustiz.fachspezifischeDaten>
                <datei><dateiname>%s</dateiname><bestandteil><code>001</code></bestandteil></datei>
                """.formatted(file));
            for (String suffix : new String[]{".p7s", ".pkcs7"}) {
                files.put(file + suffix, "Testdatei ohne echte Dokumentensignatur".getBytes(UTF_8));
                body.append("""
                    <datei><dateiname>%s</dateiname><bestandteil><code>003</code></bestandteil>
                    <dateiname.bezugsdatei>%s</dateiname.bezugsdatei></datei>
                    """.formatted(file + suffix, file));
            }
            body.append("</xjustiz.fachspezifischeDaten></dokument>");
        }
        files.put(ProjectFiles.XJUSTIZ, xml(false, body.append("</schriftgutobjekte>").toString()));
        return files;
    }

    private static void validate(Map<String, byte[]> input) throws Exception {
        var files = new ProjectFiles();
        for (var item : input.entrySet()) files.add(item.getKey(), new ByteArrayInputStream(item.getValue()));
        files.finish();
    }

    @Test
    void rejectsWrongMessageTypeForAttachments() {
        assertThrows(IOException.class, () -> validate(Map.of(ProjectFiles.XJUSTIZ, xml(false, ""))));
        assertThrows(IOException.class, () -> validate(Map.of(ProjectFiles.XJUSTIZ,
            xml(true, "<dateiname>A.pdf</dateiname>"), "A.pdf", new byte[1])));
    }

    @Test
    void rejectsWrongSignatureTargetOrComponent() {
        var packet = signedFiles();
        var body = new String(packet.get(ProjectFiles.XJUSTIZ), UTF_8);
        for (String changed : new String[]{
                body.replaceFirst("bezugsdatei>01_Plan.pdf", "bezugsdatei>02_Bild.tif"),
                body.replaceFirst("bezugsdatei>01_Plan.pdf", "bezugsdatei>01_plan.pdf"),
                body.replaceFirst("<code>003", "<code>001"),
                body.replaceFirst("<code>001", "<code>003")}) {
            packet.put(ProjectFiles.XJUSTIZ, changed.getBytes(UTF_8));
            assertThrows(IOException.class, () -> validate(packet));
        }
    }
}
