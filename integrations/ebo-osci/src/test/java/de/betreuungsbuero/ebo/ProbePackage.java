package de.betreuungsbuero.ebo;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

/** Liest lokale Testpakete. Keine Pfade aus XML öffnen. */
final class ProbePackage {
    static final String XJUSTIZ = ProjectFiles.XJUSTIZ;

    static Map<String, byte[]> read(Path directory) throws Exception {
        if (!Files.isDirectory(directory, NOFOLLOW_LINKS)) {
            throw new IOException("Entpacktes Testverzeichnis erforderlich.");
        }
        var files = new ProjectFiles();
        try (var children = Files.newDirectoryStream(directory)) {
            for (var file : children) {
                String name = file.getFileName().toString();
                if (name.equals(".DS_Store")) continue;
                if (!Files.isRegularFile(file, NOFOLLOW_LINKS)) {
                    throw new IOException("Unzulässige Datei im Testverzeichnis.");
                }
                try (var stream = Files.newInputStream(file, NOFOLLOW_LINKS)) {
                    files.add(name, stream);
                }
            }
        }
        return files.finish();
    }
}
