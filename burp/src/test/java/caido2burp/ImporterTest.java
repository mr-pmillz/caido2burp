package caido2burp;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CancellationException;
import javax.xml.stream.XMLStreamException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import static caido2burp.ImportPlan.Destination.*;
import static caido2burp.Preview.Scope.*;
import static org.junit.jupiter.api.Assertions.*;

class ImporterTest {
    static final Path SAMPLE = Path.of("examples", "caido-demo.xml");
    @TempDir Path folder;

    static final class Recorder implements ImportPlan.Target {
        final List<String> calls = new ArrayList<>();
        int failures;

        public void add(ImportPlan.Destination destination, Items.Capture item) {
            if (destination == SITE_MAP && item.row().position() == 2) throw new IllegalStateException();
            calls.add(destination.name() + "-" + item.row().position());
        }

        public void failure(ImportPlan.Destination destination, int position, RuntimeException failure) {
            failures++;
        }
    }

    private Path xml(String content) throws IOException {
        return Files.writeString(folder.resolve("example.xml"), content);
    }

    @Test void classifiesSourcesAndPreservesIndependentDestinations() throws Exception {
        Preview preview = Preview.load(SAMPLE, n -> {});
        assertEquals(4, preview.count(ALL));
        assertEquals(2, preview.count(PROXY));
        assertEquals(1, preview.count(REPLAY));
        assertEquals("—", preview.rows(PROXY).get(1).status());
        var target = new Recorder();
        var result = new ImportPlan(ALL, Set.of(), true, true, 0).run(preview, target, n -> {});
        assertEquals(3, result.mapped);
        assertEquals(4, result.organized);
        assertEquals(0, result.tabs);
        assertEquals(1, target.failures);
        assertTrue(target.calls.contains("ORGANIZER-2"));
    }

    @Test void proxySelectionAndTabLimitDoNotReimportOtherDestinations() throws Exception {
        Preview preview = Preview.load(SAMPLE, n -> {});
        var target = new Recorder();
        var first = new ImportPlan(PROXY, Set.of(), false, false, 1);
        assertEquals(1, first.count(preview));
        first.run(preview, target, n -> {});
        new ImportPlan(PROXY, Set.of(4), false, false, 10).run(preview, target, n -> {});
        new ImportPlan(REPLAY, Set.of(), false, false, 3).run(preview, target, n -> {});
        assertEquals(List.of("REPEATER-1", "REPEATER-4", "REPEATER-2"), target.calls);
    }

    @Test void zeroReplayIsExplicitAndFindingTextDoesNotCreateReplayLinks() throws Exception {
        String data = Files.readString(SAMPLE).replace("· replay ·", "· plugin ·")
                .replace("Replay Examples", "Finding [test] note\nReplay Examples");
        Preview preview = Preview.load(xml(data), n -> {});
        assertEquals(0, preview.count(REPLAY));
        var empty = new ImportPlan(REPLAY, Set.of(), false, false, 10);
        assertEquals(0, empty.count(preview));
        assertThrows(IllegalArgumentException.class, () -> empty.run(preview, new Recorder(), n -> {}));
        String linked = Files.readString(SAMPLE).replace("· replay ·", "· intercept ·");
        assertEquals(1, Preview.load(xml(linked), n -> {}).count(REPLAY));
    }

    @Test void changedInputRequiresAnotherPreview() throws Exception {
        Path path = xml(Files.readString(SAMPLE));
        var preview = Preview.load(path, n -> {});
        Files.writeString(path, "<items/>");
        var target = new Recorder();
        var plan = new ImportPlan(ALL, Set.of(), true, false, 0);
        assertThrows(IOException.class, () -> plan.run(preview, target, n -> {}));
        assertTrue(target.calls.isEmpty());
    }

    @Test void rejectsCorruptXmlAndExternalEntitiesDuringPreview() throws Exception {
        String valid = Files.readString(SAMPLE);
        String entities = valid.replace("<!DOCTYPE items [", "<!DOCTYPE items [\n<!ENTITY external SYSTEM 'file:///should-never-load'>")
                .replace("<method><![CDATA[GET]]></method>", "<method>&external;</method>");
        assertThrows(XMLStreamException.class, () -> Preview.load(xml(entities), n -> {}));
        assertThrows(XMLStreamException.class, () -> Preview.load(xml(valid.replace("base64=\"true\"", "base64=\"false\"")), n -> {}));
        assertThrows(XMLStreamException.class, () -> Preview.load(xml(valid.replace("</items>", "<item></items>")), n -> {}));
        assertThrows(XMLStreamException.class, () -> Preview.load(xml(valid.replace("<responselength>0", "<responselength>100")), n -> {}));
        assertThrows(IllegalArgumentException.class, () -> Preview.load(xml(valid.replace("R0VU", "**!!")), n -> {}));
    }

    @Test void interruptionStopsBeforeNextMessage() {
        var seen = new ArrayList<Integer>();
        try {
            assertThrows(CancellationException.class, () -> Items.read(SAMPLE, item -> {
                seen.add(item.row().position());
                Thread.currentThread().interrupt();
            }));
        } finally {
            Thread.interrupted();
        }
        assertEquals(List.of(1), seen);
    }

    @Test void previewIsBoundedAndImportsCanGoBeyondIt() throws Exception {
        String sample = Files.readString(SAMPLE);
        String one = sample.substring(sample.indexOf("<item>"), sample.indexOf("</item>") + 7);
        int count = Preview.ROW_LIMIT + 1;
        Preview preview = Preview.load(xml("<items>" + one.repeat(count) + "</items>"), n -> {});
        assertEquals(Preview.ROW_LIMIT, preview.rows(PROXY).size());
        assertEquals(count, preview.count(PROXY));
        var result = new ImportPlan(PROXY, Set.of(), false, true, 0).run(preview, new Recorder(), n -> {});
        assertEquals(count, result.organized);
    }
}
