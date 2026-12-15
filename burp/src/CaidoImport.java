package caido2burp;

import burp.api.montoya.BurpExtension;
import burp.api.montoya.MontoyaApi;
import java.awt.FlowLayout;
import java.nio.file.Path;
import java.util.List;
import javax.swing.*;
import javax.swing.filechooser.FileNameExtensionFilter;

import static burp.api.montoya.core.Annotations.annotations;
import static burp.api.montoya.core.ByteArray.byteArray;
import static burp.api.montoya.http.HttpService.httpService;
import static burp.api.montoya.http.message.HttpRequestResponse.httpRequestResponse;
import static burp.api.montoya.http.message.requests.HttpRequest.httpRequest;
import static burp.api.montoya.http.message.responses.HttpResponse.httpResponse;

public final class CaidoImport implements BurpExtension {
    @Override
    public void initialize(MontoyaApi api) {
        api.extension().setName("Caido XML importer");
        SwingUtilities.invokeLater(() -> {
            var panel = new JPanel(new FlowLayout(FlowLayout.LEFT));
            var siteMap = new JCheckBox("Target site map", true);
            var organizer = new JCheckBox("Organizer", true);
            var repeater = new JCheckBox("Open each Replay capture in a new Repeater tab");
            var choose = new JButton("Import XML…");
            var status = new JLabel("Choose a Caido to Burp XML file. Importing twice can create duplicates.");
            panel.add(siteMap);
            panel.add(organizer);
            panel.add(repeater);
            panel.add(choose);
            panel.add(status);
            choose.addActionListener(event -> {
                if (!siteMap.isSelected() && !organizer.isSelected() && !repeater.isSelected()) {
                    status.setText("Select a destination first.");
                    return;
                }
                var picker = new JFileChooser();
                picker.setFileFilter(new FileNameExtensionFilter("Burp Save items XML", "xml"));
                if (picker.showOpenDialog(panel) != JFileChooser.APPROVE_OPTION) return;
                choose.setEnabled(false);
                siteMap.setEnabled(false);
                organizer.setEnabled(false);
                repeater.setEnabled(false);
                status.setText("Checking XML…");
                var job = new ImportJob(api, picker.getSelectedFile().toPath(),
                        siteMap.isSelected(), organizer.isSelected(), repeater.isSelected()) {
                    @Override protected void process(List<String> updates) {
                        status.setText(updates.get(updates.size() - 1));
                    }
                    @Override protected void done() {
                        choose.setEnabled(true);
                        siteMap.setEnabled(true);
                        organizer.setEnabled(true);
                        repeater.setEnabled(true);
                        try {
                            status.setText(get());
                        } catch (Exception ex) {
                            status.setText("Import stopped. Check the extension output for details.");
                            api.logging().logToError("Import stopped after " + processed + " items. " +
                                    "Check the XML format and message lengths. " + (ex.getCause() == null ? ex : ex.getCause()).getClass().getSimpleName());
                        }
                    }
                };
                job.execute();
            });
            api.userInterface().registerSuiteTab("Caido import", panel);
        });
    }

    private static class ImportJob extends SwingWorker<String, String> {
        final MontoyaApi api;
        final Path file;
        private final boolean addSiteMap, addOrganizer, addRepeater;
        int processed, mapped, organized, tabs, failures;

        ImportJob(MontoyaApi api, Path file, boolean siteMap, boolean organizer, boolean repeater) {
            this.api = api;
            this.file = file;
            this.addSiteMap = siteMap;
            this.addOrganizer = organizer;
            this.addRepeater = repeater;
        }

        @Override protected String doInBackground() throws Exception {
            int total = Items.read(file, item -> {});
            publish("Importing " + total + " items…");
            Items.read(file, item -> {
                processed++;
                try {
                    var service = httpService(item.host(), item.port(), item.secure());
                    var request = httpRequest(service, byteArray(item.request()));
                    var response = item.response().length == 0 ? null : httpResponse(byteArray(item.response()));
                    var pair = httpRequestResponse(request, response, annotations(item.notes()));
                    if (addSiteMap) attempt("Site map", () -> { api.siteMap().add(pair); mapped++; });
                    if (addOrganizer) attempt("Organizer", () -> { api.organizer().sendToOrganizer(pair); organized++; });
                    if (addRepeater && item.replay()) attempt("Repeater", () -> {
                        api.repeater().sendToRepeater(request, "Caido " + processed);
                        tabs++;
                    });
                } catch (RuntimeException ex) {
                    report("Message", ex);
                }
                if (processed % 50 == 0) publish("Processed " + processed + " of " + total);
            });
            return "Read " + processed + " items · Site map " + mapped + " · Organizer " + organized +
                    " · Repeater tabs " + tabs + " · Failed operations " + failures;
        }

        private void attempt(String action, Runnable operation) {
            try {
                operation.run();
            } catch (RuntimeException ex) {
                report(action, ex);
            }
        }

        private void report(String action, RuntimeException ex) {
            failures++;
            api.logging().logToError(action + " failed for item " + processed + " (" + ex.getClass().getSimpleName() + ")");
        }
    }
}
