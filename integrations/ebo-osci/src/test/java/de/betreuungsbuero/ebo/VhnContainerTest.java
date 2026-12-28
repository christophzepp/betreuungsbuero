package de.betreuungsbuero.ebo;

import de.osci.osci12.messageparts.Content;
import de.osci.osci12.messageparts.ContentContainer;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.xml.sax.SAXException;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.*;
import static de.betreuungsbuero.ebo.LabVhn.testXml;

class VhnContainerTest {
    static final byte[] NOT_A_SIGNATURE = "TESTDATEN – KEINE SIGNATUR".getBytes(UTF_8);
    private static final byte[] A = "A".getBytes(UTF_8);
    private static final byte[] B = "B".getBytes(UTF_8);
    private static final Map<String, byte[]> FILES = Map.of(ProjectFiles.XJUSTIZ, A, "B.pdf", B);

    @Test
    void acceptsReorderedAndRepeatedDocuments() throws Exception {
        var project = Map.of(ProjectFiles.XJUSTIZ, A, "B.pdf", B, "C.pdf", B);
        for (String algorithm : List.of("SHA-256", "SHA-384", "SHA-512")) {
            var xml = testXml(List.of(B, B, A), algorithm);
            var container = VhnContainer.create(project, xml, NOT_A_SIGNATURE);
            assertEquals("vhn_coco", container.getRefID());
            for (var attachment : container.getAttachments()) assertFalse(attachment.isEncrypted());
        }
    }

    @Test
    void rejectsMissingExtraOrWrongHashes() throws Exception {
        for (var hashes : List.of(List.of(B), List.of(A, B, B), List.of(B, B), List.of(A, A))) {
            var xml = testXml(hashes, "SHA-256");
            assertThrows(IOException.class, () -> VhnContainer.create(FILES, xml, NOT_A_SIGNATURE));
        }
    }

    @Test
    void rejectsMismatchedProjectWhenReading() throws Exception {
        var xml = testXml(FILES.values(), "SHA-256");
        var container = VhnContainer.create(FILES, xml, NOT_A_SIGNATURE);
        var changed = Map.of(ProjectFiles.XJUSTIZ, B, "B.pdf", B);
        var error = assertThrows(IOException.class, () -> VhnContainer.read(container, changed));
        assertTrue(error.getMessage().contains("Prüfsummen"));
    }

    @Test
    void rejectsUnexpectedContainerAndDuplicateAttachment() throws Exception {
        var xml = testXml(FILES.values(), "SHA-256");
        var container = VhnContainer.create(FILES, xml, NOT_A_SIGNATURE);
        container.setRefID("anderer_container");
        assertThrows(IOException.class, () -> VhnContainer.read(container, FILES));
        var duplicate = VhnContainer.create(FILES, xml, NOT_A_SIGNATURE);
        for (var attachment : duplicate.getAttachments()) attachment.setRefID("vhn.xml");
        assertThrows(IOException.class, () -> VhnContainer.read(duplicate, FILES));
    }

    @Test
    void rejectsMixedAlgorithmsAndMissingSignature() throws Exception {
        var xml = testXml(FILES.values(), "SHA-256");
        var mixed = new String(xml, UTF_8).replaceFirst("SHA256", "SHA384").getBytes(UTF_8);
        assertThrows(IOException.class, () -> VhnContainer.create(FILES, mixed, NOT_A_SIGNATURE));
        assertThrows(IOException.class, () -> VhnContainer.create(FILES, xml, new byte[0]));
    }

    @Test
    void rejectsFreeTextAndNestedContent() throws Exception {
        var container = VhnContainer.create(FILES, testXml(FILES.values(), "SHA-256"), NOT_A_SIGNATURE);
        container.addContent(new Content("Unzulässiger Freitext"));
        assertThrows(IOException.class, () -> VhnContainer.read(container, FILES));
        assertThrows(IOException.class, () -> OsciProject.requireAttachmentsOnly(container));
        var nested = new ContentContainer();
        nested.addContent(new Content(new ContentContainer()));
        assertThrows(IOException.class, () -> OsciProject.requireAttachmentsOnly(nested));
    }

    @Test
    void rejectsUnsafeOrMalformedXml() throws Exception {
        var xml = new String(testXml(FILES.values(), "SHA-256"), UTF_8);
        for (String input : List.of("<!DOCTYPE VHN>" + xml, xml.replace("SHA256", "MD5"),
                xml.replace("Hashwert", "AnderesElement"))) {
            assertThrows(SAXException.class, () -> VhnContainer.create(FILES, input.getBytes(UTF_8), NOT_A_SIGNATURE));
        }
    }
}
