package caido2burp;

import java.awt.BorderLayout;
import java.awt.Component;
import java.awt.FlowLayout;
import java.awt.Font;
import java.awt.Frame;
import java.nio.file.Path;
import java.text.ParseException;
import java.util.List;
import java.util.concurrent.CancellationException;
import java.util.concurrent.ExecutionException;
import java.util.function.BiConsumer;
import java.util.function.Consumer;
import javax.swing.*;
import javax.swing.filechooser.FileNameExtensionFilter;
import javax.xml.stream.XMLStreamException;

import static caido2burp.Preview.Scope;

final class ImportPanel extends JPanel {
    private final Frame owner;
    private final ImportPlan.Target target;
    private final BiConsumer<String, Throwable> log;
    private final JButton choose = new JButton("Choose XML…");
    private final JButton clear = new JButton("Clear preview");
    private final JButton deselect = new JButton("Clear selection");
    private final JButton cancel = new JButton("Cancel");
    private final JComboBox<Scope> filter = new JComboBox<>(Scope.values());
    private final JLabel summary = new JLabel("Choose a Base64 Save items XML file to preview its contents.");
    private final JLabel matches = new JLabel();
    private final HistoryTable history = new HistoryTable();
    private final JCheckBox siteMap = new JCheckBox("Target site map", true);
    private final JCheckBox organizer = new JCheckBox("Organizer", true);
    private final JButton store = new JButton();
    private final JSpinner limit = new JSpinner(new SpinnerNumberModel(10, 1, Integer.MAX_VALUE, 1));
    private final JButton repeat = new JButton();
    private final JLabel status = new JLabel(" ");
    private final JProgressBar progress = new JProgressBar();
    private volatile SwingWorker<?, ?> worker;
    private volatile boolean closed;
    private Preview preview;
    private JFileChooser picker;

    ImportPanel(Frame owner, ImportPlan.Target target, BiConsumer<String, Throwable> log) {
        super(new BorderLayout(8, 8));
        this.owner = owner;
        this.target = target;
        this.log = log;
        setBorder(BorderFactory.createEmptyBorder(12, 14, 12, 14));
        var heading = new JLabel("Caido Traffic Importer");
        heading.setFont(heading.getFont().deriveFont(Font.BOLD, heading.getFont().getSize2D() + 3));
        var top = new JPanel();
        top.setLayout(new BoxLayout(top, BoxLayout.Y_AXIS));
        top.add(line(heading, choose, clear));
        top.add(line(summary));
        var label = new JLabel("Show");
        label.setLabelFor(filter);
        top.add(line(label, filter, deselect, matches));
        add(top, BorderLayout.NORTH);
        add(new JScrollPane(history), BorderLayout.CENTER);

        var controls = new JPanel();
        controls.setLayout(new BoxLayout(controls, BoxLayout.Y_AXIS));
        controls.add(line(new JLabel("Select rows to narrow both actions. With no selection, actions use the current filter.")));
        controls.add(line(siteMap, organizer, store, new JLabel("Repeated imports can create duplicates.")));
        var max = new JLabel("Maximum tabs");
        max.setLabelFor(limit);
        ((JSpinner.DefaultEditor) limit.getEditor()).getTextField().setColumns(5);
        controls.add(line(max, limit, repeat, new JLabel("Opens unsent copies in file order.")));
        controls.add(line(new JLabel("Preview is local to this tab. Burp Proxy history stays unchanged.")));
        controls.add(line(cancel, progress, status));
        add(controls, BorderLayout.SOUTH);

        choose.addActionListener(e -> chooseFile());
        clear.addActionListener(e -> reset());
        filter.addActionListener(e -> showGroup());
        history.getSelectionModel().addListSelectionListener(e -> {
            if (!e.getValueIsAdjusting()) refresh();
        });
        deselect.addActionListener(e -> history.clearSelection());
        siteMap.addActionListener(e -> refresh());
        organizer.addActionListener(e -> refresh());
        limit.addChangeListener(e -> refresh());
        store.addActionListener(e -> execute(false));
        repeat.addActionListener(e -> execute(true));
        cancel.addActionListener(e -> stop());
        refresh();
    }

    private static JPanel line(Component... components) {
        var panel = new JPanel(new FlowLayout(FlowLayout.LEADING, 6, 4));
        for (Component component : components) panel.add(component);
        return panel;
    }

    private Scope scope() {
        return (Scope) filter.getSelectedItem();
    }

    private void refresh() {
        boolean idle = worker == null && !closed;
        int total = preview == null ? 0 : preview.count(scope());
        int selected = history.getSelectedRowCount();
        int count = selected == 0 ? total : selected;
        int tabs = Math.min(count, (int) limit.getValue());
        String message = selected > 0 ? selected + " selected" : total + " matching";
        if (total > Preview.ROW_LIMIT) message += " · Preview shows the first " + Preview.ROW_LIMIT;
        if (preview != null && total == 0) message = "No " + scope() + " captures in this file. Choose another filter.";
        matches.setText(preview == null ? "" : message);
        choose.setEnabled(idle);
        clear.setEnabled(idle && preview != null);
        filter.setEnabled(idle && preview != null);
        history.setEnabled(idle && total > 0);
        deselect.setEnabled(idle && selected > 0);
        siteMap.setEnabled(idle);
        organizer.setEnabled(idle);
        limit.setEnabled(idle);
        store.setEnabled(idle && count > 0 && (siteMap.isSelected() || organizer.isSelected()));
        store.setText("Import " + count + (count == 1 ? " request" : " requests"));
        repeat.setEnabled(idle && tabs > 0);
        repeat.setText("Open " + (tabs < count ? "first " : "") + tabs + (tabs == 1 ? " tab" : " tabs") + " in Repeater");
        cancel.setVisible(!idle);
        progress.setVisible(!idle);
    }

    private void showGroup() {
        history.display(preview == null ? List.of() : preview.rows(scope()));
        refresh();
    }

    private void reset() {
        preview = null;
        history.display(List.of());
        filter.setSelectedItem(Scope.ALL);
        summary.setText("Choose a Base64 Save items XML file to preview its contents.");
        status.setText(" ");
        refresh();
    }

    private void chooseFile() {
        picker = new JFileChooser();
        picker.setFileFilter(new FileNameExtensionFilter("Burp Save items XML", "xml"));
        try {
            if (picker.showOpenDialog(owner) == JFileChooser.APPROVE_OPTION && !closed) {
                load(picker.getSelectedFile().toPath());
            }
        } finally {
            picker = null;
        }
    }

    void load(Path file) {
        reset();
        start("Checking XML", 0, update -> Preview.load(file, update::accept), result -> {
            preview = result;
            summary.setText(result.summary());
            showGroup();
            status.setText("Preview ready. No items have been imported.");
        });
    }

    private void execute(boolean repeater) {
        if (preview == null || worker != null || closed) return;
        try {
            limit.commitEdit();
        } catch (ParseException error) {
            status.setText("Enter a positive whole number for the tab limit.");
            return;
        }
        Preview snapshot = preview;
        var plan = new ImportPlan(scope(), history.positions(), !repeater && siteMap.isSelected(),
                !repeater && organizer.isSelected(), repeater ? (int) limit.getValue() : 0);
        int count = plan.count(snapshot);
        if (repeater && count > 10 && JOptionPane.showConfirmDialog(owner,
                "Open " + count + " new Repeater tabs? Large imports can slow down Burp.",
                "Confirm Repeater tabs", JOptionPane.OK_CANCEL_OPTION, JOptionPane.WARNING_MESSAGE)
                != JOptionPane.OK_OPTION) return;
        start(repeater ? "Opening tabs" : "Importing", count,
                update -> plan.run(snapshot, target, update::accept),
                result -> status.setText(result.summary()));
    }

    private interface Work<T> {
        T run(Consumer<Integer> progress) throws Exception;
    }

    private <T> void start(String title, int total, Work<T> work, Consumer<T> success) {
        if (closed || worker != null) return;
        status.setText(title + "…");
        progress.setIndeterminate(total == 0);
        progress.setMaximum(total);
        progress.setValue(0);
        var task = new SwingWorker<T, Integer>() {
            @Override protected T doInBackground() throws Exception {
                return work.run(value -> publish(value));
            }
            @Override protected void process(List<Integer> updates) {
                if (closed || worker != this || isCancelled()) return;
                int done = updates.get(updates.size() - 1);
                progress.setValue(done);
                status.setText(title + " · " + done + (total == 0 ? "" : " of " + total));
            }
            @Override protected void done() {
                if (closed || worker != this) return;
                worker = null;
                try {
                    success.accept(get());
                } catch (CancellationException e) {
                    status.setText("Canceled. Any items already added remain in Burp.");
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                } catch (ExecutionException e) {
                    Throwable cause = e.getCause();
                    String reason = cause instanceof XMLStreamException || cause instanceof IllegalArgumentException
                            ? "Check the Save items format, Base64 data and size limits."
                            : "Check the file and reload the preview.";
                    status.setText(title + " stopped. " + reason);
                    log.accept(title + " failed", cause);
                } finally {
                    progress.setIndeterminate(false);
                    refresh();
                }
            }
        };
        worker = task;
        refresh();
        if (closed) task.cancel(true);
        else task.execute();
    }

    private void stop() {
        var active = worker;
        if (active != null) active.cancel(true);
    }

    void close() {
        closed = true;
        stop();
        SwingUtilities.invokeLater(() -> {
            if (picker != null) picker.cancelSelection();
            reset();
        });
    }
}
