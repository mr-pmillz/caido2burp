package caido2burp;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.BasicFileAttributes;
import java.nio.file.attribute.FileTime;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.function.IntConsumer;
import javax.xml.stream.XMLStreamException;

final class Preview {
    enum Scope {
        ALL("All requests"), PROXY("Caido HTTP history"), REPLAY("Caido Replay");
        private final String label;
        Scope(String label) { this.label = label; }
        public String toString() { return label; }

        boolean matches(Items.Row row) {
            return switch (this) {
                case ALL -> true;
                case PROXY -> row.proxy();
                case REPLAY -> row.replay();
            };
        }
    }

    private record Version(Object key, long size, FileTime modified) {
        static Version read(Path path) throws IOException {
            var attributes = Files.readAttributes(path, BasicFileAttributes.class);
            if (!attributes.isRegularFile()) throw new IOException("Choose a regular XML file");
            return new Version(attributes.fileKey(), attributes.size(), attributes.lastModifiedTime());
        }
    }

    private static class Group {
        int count;
        final List<Items.Row> rows = new ArrayList<>();
    }

    static final int ROW_LIMIT = 10_000;
    private final Path file;
    private final Version version;
    private final EnumMap<Scope, Group> groups = new EnumMap<>(Scope.class);
    private int missing;

    private Preview(Path file) throws IOException {
        this.file = file;
        version = Version.read(file);
        for (var scope : Scope.values()) groups.put(scope, new Group());
    }

    static Preview load(Path file, IntConsumer progress) throws IOException, XMLStreamException {
        Preview preview = new Preview(file);
        Items.read(file, item -> {
            var row = item.row();
            for (var scope : Scope.values()) {
                if (!scope.matches(row)) continue;
                Group group = preview.groups.get(scope);
                group.count++;
                if (group.count <= ROW_LIMIT) group.rows.add(row);
            }
            if (item.response().length == 0) preview.missing++;
            if (row.position() % 250 == 0) progress.accept(row.position());
        });
        preview.checkedPath();
        return preview;
    }

    Path checkedPath() throws IOException {
        if (!version.equals(Version.read(file))) throw new IOException("XML changed since preview");
        return file;
    }

    int count(Scope scope) { return groups.get(scope).count; }
    List<Items.Row> rows(Scope scope) { return groups.get(scope).rows; }

    String summary() {
        return String.format("%,d requests   ·   %,d proxy   ·   %,d Replay   ·   %,d without a response",
                count(Scope.ALL), count(Scope.PROXY), count(Scope.REPLAY), missing);
    }
}
