package de.betreuungsbuero.ebo;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Map;
import java.util.UUID;
import java.util.zip.CRC32;
import javax.xml.parsers.ParserConfigurationException;
import org.w3c.dom.Element;
import org.xml.sax.SAXException;

/** Nur das ZIP-Profil von bundle.js. Kein Entpacken auf Platte, kein Deflate oder ZIP64. */
final class LabPackage {
    static final int MAX_ZIP_BYTES = 201_000_000;
    private static final String NS = "http://www.xjustiz.de";
    private record Entry(int offset, byte[] header, byte[] name) {}

    private LabPackage() {}

    static Map<String, byte[]> read(InputStream input, int length) throws IOException, SAXException {
        require(length >= 22 && length <= MAX_ZIP_BYTES);
        var entries = new ArrayList<Entry>();
        var files = new ProjectFiles();
        int position = 0;
        var magic = bytes(input, 4);
        while (magic.getInt(0) == 0x04034b50) {
            require(entries.size() < ProjectFiles.MAX_FILES);
            var local = bytes(input, 26);
            int size = local.getInt(18);
            int nameSize = local.getShort(22);
            require(local.getShort(2) == 2048 && local.getShort(4) == 0 && local.getShort(24) == 0 &&
                nameSize > 0 && nameSize <= 360 && size > 0 && local.getInt(14) == size &&
                position + 30L + nameSize + size <= length);
            var raw = bytes(input, nameSize);
            var name = StandardCharsets.UTF_8.newDecoder().decode(raw).toString();
            var data = files.add(name, input, size);
            var crc = new CRC32();
            crc.update(data);
            require((int) crc.getValue() == local.getInt(10));
            entries.add(new Entry(position, local.array(), raw.array()));
            position += 30 + nameSize + size;
            magic = bytes(input, 4);
        }
        // Lokale und zentrale Einträge müssen paarweise übereinstimmen, einschließlich CRC und Offset.
        int directory = position;
        for (var entry : entries) {
            require(magic.getInt(0) == 0x02014b50);
            var central = bytes(input, 42);
            require(Arrays.equals(entry.header(), 0, 26, central.array(), 2, 28) &&
                central.getShort(28) == 0 && central.getShort(30) == 0 && central.getInt(34) == 0 &&
                central.getInt(38) == entry.offset() &&
                Arrays.equals(entry.name(), bytes(input, entry.name().length).array()));
            position += 46 + entry.name().length;
            magic = bytes(input, 4);
        }
        require(!entries.isEmpty() && magic.getInt(0) == 0x06054b50);
        var end = bytes(input, 18);
        require(end.getInt(0) == 0 && end.getShort(4) == entries.size() && end.getShort(6) == entries.size() &&
            end.getInt(8) == position - directory && end.getInt(12) == directory && end.getShort(16) == 0 &&
            position + 22 == length && input.read() == -1);
        var result = files.finish();
        requireMessageId(result.get(ProjectFiles.XJUSTIZ));
        return result;
    }

    private static void requireMessageId(byte[] xml) throws IOException, SAXException {
        try {
            var root = ProjectFiles.secureBuilder().parse(new ByteArrayInputStream(xml)).getDocumentElement();
            var header = one(root, "nachrichtenkopf");
            var sender = one(header, "absender");
            String id = one(sender, "eigeneNachrichtenID").getTextContent();
            require(UUID.fromString(id).toString().equals(id));
        } catch (ParserConfigurationException | IllegalArgumentException e) {
            throw new IOException("Keine gültige XJustiz-ID.", e);
        }
    }

    private static Element one(Element parent, String localName) throws IOException {
        var items = parent.getElementsByTagNameNS(NS, localName);
        require(items.getLength() == 1 && items.item(0).getParentNode() == parent);
        return (Element) items.item(0);
    }

    private static ByteBuffer bytes(InputStream input, int size) throws IOException {
        var data = input.readNBytes(size);
        require(data.length == size);
        return ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN);
    }

    private static void require(boolean valid) throws IOException {
        if (!valid) throw new IOException("Ungültiges Testpaket.");
    }
}
