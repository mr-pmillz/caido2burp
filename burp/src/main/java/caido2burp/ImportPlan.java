package caido2burp;

import java.io.IOException;
import java.util.Set;
import java.util.function.IntConsumer;
import javax.xml.stream.XMLStreamException;

record ImportPlan(Preview.Scope scope, Set<Integer> selected, boolean siteMap, boolean organizer, int tabLimit) {
    enum Destination { SITE_MAP, ORGANIZER, REPEATER }

    interface Target {
        void add(Destination destination, Items.Capture item);
        void failure(Destination destination, int position, RuntimeException error);
    }

    ImportPlan {
        selected = Set.copyOf(selected);
        if (tabLimit < 0 || (tabLimit > 0) == (siteMap || organizer)) {
            throw new IllegalArgumentException("Choose storage or Repeater");
        }
    }

    int count(Preview preview) {
        int total = selected.isEmpty() ? preview.count(scope) : selected.size();
        return tabLimit == 0 ? total : Math.min(total, tabLimit);
    }

    static final class Result {
        int processed, mapped, organized, tabs, failures;

        private void deliver(Target target, Destination destination, Items.Capture item) {
            Items.checkInterrupted();
            try {
                target.add(destination, item);
                switch (destination) {
                    case SITE_MAP -> mapped++;
                    case ORGANIZER -> organized++;
                    case REPEATER -> tabs++;
                }
            } catch (RuntimeException error) {
                failures++;
                target.failure(destination, item.row().position(), error);
            }
        }

        String summary() {
            return String.format("Processed %,d   ·   Site map %,d   ·   Organizer %,d   ·   Repeater tabs %,d   ·   Errors %,d",
                    processed, mapped, organized, tabs, failures);
        }
    }

    Result run(Preview preview, Target target, IntConsumer progress) throws IOException, XMLStreamException {
        Result result = new Result();
        int expected = count(preview);
        if (expected == 0) throw new IllegalArgumentException("No matching requests");
        Items.scan(preview.checkedPath(), item -> {
            Items.Row row = item.row();
            if (!scope.matches(row) || (!selected.isEmpty() && !selected.contains(row.position()))) return true;
            if (siteMap) result.deliver(target, Destination.SITE_MAP, item);
            if (organizer) result.deliver(target, Destination.ORGANIZER, item);
            if (tabLimit > 0) result.deliver(target, Destination.REPEATER, item);
            result.processed++;
            if (result.processed % 25 == 0) progress.accept(result.processed);
            return result.processed < expected;
        });
        if (result.processed != expected) throw new IOException("Item count changed since preview");
        return result;
    }
}
