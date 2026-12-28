package de.betreuungsbuero.ebo;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Arrays;
import org.junit.jupiter.api.Test;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.*;

class ProjectLimitsTest {
    @Test
    void includesXmlInTotalAndCountsExactlyOneThousandFiles() throws Exception {
        var files = new ProjectFiles();
        var xml = new StringBuilder("<nachricht.gds.uebermittlungSchriftgutobjekte.0005005 xmlns=\"http://www.xjustiz.de\">");
        for (int i = 1; i <= 999; i++) xml.append("<dateiname>").append(i).append(".pdf</dateiname>");
        xml.append("</nachricht.gds.uebermittlungSchriftgutobjekte.0005005>");
        var bytes = xml.toString().getBytes(UTF_8);
        files.add(ProjectFiles.XJUSTIZ, new ByteArrayInputStream(bytes));
        var chunk = new byte[200_000];
        for (int i = 1; i < 999; i++) files.add(i + ".pdf", new ByteArrayInputStream(chunk));
        int left = 200_000_000 - 998 * chunk.length - bytes.length;
        assertThrows(IOException.class, () -> files.add("999.pdf", new ByteArrayInputStream(new byte[left + 1])));
        files.add("999.pdf", new ByteArrayInputStream(new byte[left]));
        assertEquals(1_000, files.finish().size());
        assertEquals(200_000_000, files.finish().values().stream().mapToInt(file -> file.length).sum());
    }

    @Test
    void rejectsFileOneThousandAndOneWithSpareBytes() throws Exception {
        var files = new ProjectFiles();
        for (int i = 0; i < 1000; i++) files.add(i + ".pdf", new ByteArrayInputStream(new byte[1]));
        assertThrows(IOException.class, () -> files.add("extra.pdf", new ByteArrayInputStream(new byte[1])));
    }

    @Test
    void xmlAndFileNameLimits() throws Exception {
        var files = new ProjectFiles();
        byte[] xml = new byte[8 * 1024 * 1024 + 1];
        Arrays.fill(xml, (byte) ' ');
        assertThrows(IOException.class, () -> files.add(ProjectFiles.XJUSTIZ, new ByteArrayInputStream(xml)));
        files.add(ProjectFiles.XJUSTIZ, new ByteArrayInputStream(xml, 0, xml.length - 1));
        files.add("a".repeat(86) + ".pdf", new ByteArrayInputStream(new byte[1]));
        assertThrows(IOException.class, () -> files.add("a".repeat(87) + ".pdf", new ByteArrayInputStream(new byte[1])));
    }
}
