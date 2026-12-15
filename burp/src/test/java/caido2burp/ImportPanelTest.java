package caido2burp;

import java.awt.Component;
import java.awt.Container;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import java.util.stream.Stream;
import javax.swing.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import static org.junit.jupiter.api.Assertions.*;

class ImportPanelTest {
    private static <T> T ui(Callable<T> operation) throws Exception {
        var task = new FutureTask<>(operation);
        SwingUtilities.invokeAndWait(task);
        return task.get();
    }

    private static Stream<Component> controls(Component component) {
        if (!(component instanceof Container container)) return Stream.of(component);
        return Stream.concat(Stream.of(container), Stream.of(container.getComponents()).flatMap(ImportPanelTest::controls));
    }

    private static void await(BooleanSupplier ready) throws Exception {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(8);
        while (System.nanoTime() < deadline) {
            if (ui(ready::getAsBoolean)) return;
            Thread.sleep(25);
        }
        fail("Import panel did not finish");
    }

    @Test void proxyOnlyFileSupportsSelectedRepeaterTabsWithoutDuplicatingStorage(@TempDir Path directory) throws Exception {
        var input = Files.writeString(directory.resolve("proxy.xml"), Files.readString(ImporterTest.SAMPLE)
                .replace("· replay ·", "· intercept ·").replace("Replay Examples", "Example"));
        var calls = new CopyOnWriteArrayList<String>();
        var errors = new CopyOnWriteArrayList<Throwable>();
        var target = new ImportPlan.Target() {
            public void add(ImportPlan.Destination destination, Items.Capture item) {
                if (SwingUtilities.isEventDispatchThread()) errors.add(new AssertionError("Import ran on EDT"));
                calls.add(destination + "-" + item.row().id());
            }
            public void failure(ImportPlan.Destination destination, int position, RuntimeException error) {
                errors.add(error);
            }
        };
        var panel = ui(() -> new ImportPanel(null, target, (message, error) -> errors.add(error)));
        var table = ui(() -> controls(panel).filter(HistoryTable.class::isInstance)
                .map(HistoryTable.class::cast).findFirst().orElseThrow());
        try {
            var source = ui(() -> (JComboBox<?>) controls(panel).filter(JComboBox.class::isInstance)
                    .findFirst().orElseThrow());
            var tabs = ui(() -> controls(panel).filter(JButton.class::isInstance).map(JButton.class::cast)
                    .filter(button -> button.getText() != null && button.getText().contains("in Repeater"))
                    .findFirst().orElseThrow());
            ui(() -> { panel.load(input); return null; });
            await(() -> source.isEnabled() && table.getRowCount() == 4);
            assertTrue(calls.isEmpty());
            ui(() -> {
                source.setSelectedItem(Preview.Scope.REPLAY);
                assertEquals(0, table.getRowCount());
                assertFalse(tabs.isEnabled());
                source.setSelectedItem(Preview.Scope.PROXY);
                assertEquals(3, table.getRowCount());
                table.setRowSelectionInterval(2, 2);
                assertTrue(tabs.getText().contains("1 tab"));
                tabs.doClick();
                return null;
            });
            await(tabs::isEnabled);
            assertTrue(errors.isEmpty());
            assertEquals(List.of("REPEATER-4"), calls);
        } finally {
            panel.close();
        }
        await(() -> table.getRowCount() == 0);
    }
}
