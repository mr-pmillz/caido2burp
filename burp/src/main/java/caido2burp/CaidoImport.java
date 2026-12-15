package caido2burp;

import burp.api.montoya.BurpExtension;
import burp.api.montoya.MontoyaApi;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.swing.SwingUtilities;

import static burp.api.montoya.core.Annotations.annotations;
import static burp.api.montoya.core.ByteArray.byteArray;
import static burp.api.montoya.http.HttpService.httpService;
import static burp.api.montoya.http.message.HttpRequestResponse.httpRequestResponse;
import static burp.api.montoya.http.message.requests.HttpRequest.httpRequest;
import static burp.api.montoya.http.message.responses.HttpResponse.httpResponse;

public final class CaidoImport implements BurpExtension {
    private final AtomicBoolean unloaded = new AtomicBoolean();
    private volatile ImportPanel panel;

    @Override
    public void initialize(MontoyaApi api) {
        api.extension().setName("Caido Traffic Importer");
        api.extension().registerUnloadingHandler(() -> {
            unloaded.set(true);
            ImportPanel active = panel;
            if (active != null) active.close();
        });
        SwingUtilities.invokeLater(() -> {
            if (unloaded.get()) return;
            var ui = api.userInterface();
            var view = new ImportPanel(ui.swingUtils().suiteFrame(), new BurpTarget(api),
                    (message, failure) -> report(api, message, failure));
            panel = view;
            if (unloaded.get()) {
                view.close();
                return;
            }
            ui.applyThemeToComponent(view);
            ui.registerSuiteTab("Caido import", view);
        });
    }

    private static void report(MontoyaApi api, String message, Throwable error) {
        var sanitized = new Exception(error.getClass().getName());
        sanitized.setStackTrace(error.getStackTrace());
        api.logging().logToError(message, sanitized);
    }

    private record BurpTarget(MontoyaApi api) implements ImportPlan.Target {
        @Override
        public void add(ImportPlan.Destination destination, Items.Capture item) {
            var service = httpService(item.host(), item.port(), item.secure());
            var request = httpRequest(service, byteArray(item.request()));
            if (destination == ImportPlan.Destination.REPEATER) {
                var row = item.row();
                String label = row.id().equals("—") ? "Item " + row.position() : "Caido #" + row.id();
                api.repeater().sendToRepeater(request, label);
                return;
            }
            var response = item.response().length == 0 ? null : httpResponse(byteArray(item.response()));
            var pair = httpRequestResponse(request, response, annotations(item.notes()));
            if (destination == ImportPlan.Destination.SITE_MAP) api.siteMap().add(pair);
            else api.organizer().sendToOrganizer(pair);
        }

        @Override
        public void failure(ImportPlan.Destination destination, int position, RuntimeException error) {
            report(api, destination + " failed for XML item " + position, error);
        }
    }
}
