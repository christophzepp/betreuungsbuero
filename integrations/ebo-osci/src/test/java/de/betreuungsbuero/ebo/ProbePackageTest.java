package de.betreuungsbuero.ebo;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.xml.sax.SAXException;

import static org.junit.jupiter.api.Assertions.assertThrows;

class ProbePackageTest {
    private static final Path EXAMPLE = Path.of("src/test/resources/probe");

    @Test
    void rejectsUnlistedDocuments(@TempDir Path temp) throws Exception {
        Files.copy(EXAMPLE.resolve(ProbePackage.XJUSTIZ), temp.resolve(ProbePackage.XJUSTIZ));
        Files.copy(EXAMPLE.resolve("Antrag.pdf"), temp.resolve("Antrag.pdf"));
        Files.copy(EXAMPLE.resolve("Antrag.pdf"), temp.resolve("Zusatz.pdf"));
        assertThrows(IOException.class, () -> ProbePackage.read(temp));
    }

    @Test
    void rejectsMissingDocuments(@TempDir Path temp) throws Exception {
        Files.copy(EXAMPLE.resolve(ProbePackage.XJUSTIZ), temp.resolve(ProbePackage.XJUSTIZ));
        assertThrows(IOException.class, () -> ProbePackage.read(temp));
    }

    @Test
    void rejectsDoctype(@TempDir Path temp) throws Exception {
        Files.writeString(temp.resolve(ProbePackage.XJUSTIZ), "<!DOCTYPE probe><probe/>");
        Files.copy(EXAMPLE.resolve("Antrag.pdf"), temp.resolve("Antrag.pdf"));
        assertThrows(SAXException.class, () -> ProbePackage.read(temp));
    }
}
