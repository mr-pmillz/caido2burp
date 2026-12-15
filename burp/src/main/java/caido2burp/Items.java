package caido2burp;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.concurrent.CancellationException;
import java.util.function.Consumer;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import javax.xml.XMLConstants;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;

import static javax.xml.stream.XMLStreamConstants.*;

final class Items {
    private static final int TEXT_LIMIT = 1024 * 1024;
    private static final int ENCODED_LIMIT = 96 * 1024 * 1024;
    private static final Pattern ORIGIN = Pattern.compile("^Caido #(\\d+) · ([a-z_]+) · ");
    private static final Pattern REPLAY = Pattern.compile("(?m)^Replay .+ / .+ #\\d+$");

    record Row(int position, String id, String source, boolean replay, String time,
               String method, String host, String path, String status, int bytes) {
        boolean proxy() {
            return source.equals("intercept");
        }
    }

    record Capture(Row row, String host, int port, boolean secure, byte[] request, byte[] response, String notes) {}

    static int read(Path path, Consumer<Capture> accept) throws IOException, XMLStreamException {
        return scan(path, item -> {
            accept.accept(item);
            return true;
        });
    }

    static int scan(Path path, Predicate<Capture> accept) throws IOException, XMLStreamException {
        XMLInputFactory factory = XMLInputFactory.newDefaultFactory();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        factory.setProperty(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setXMLResolver((publicId, systemId, base, namespace) -> {
            throw new XMLStreamException("External XML resources are disabled");
        });
        try (var input = Files.newInputStream(path)) {
            XMLStreamReader xml = factory.createXMLStreamReader(input);
            try {
                while (xml.hasNext() && xml.next() != START_ELEMENT) checkInterrupted();
                xml.require(START_ELEMENT, null, "items");
                int count = 0;
                while (xml.nextTag() == START_ELEMENT) {
                    checkInterrupted();
                    xml.require(START_ELEMENT, null, "item");
                    Capture capture = item(xml, ++count);
                    checkInterrupted();
                    if (!accept.test(capture)) return count;
                }
                xml.require(END_ELEMENT, null, "items");
                while (xml.hasNext()) xml.next();
                if (count == 0) throw new XMLStreamException("No saved items");
                return count;
            } finally {
                xml.close();
            }
        }
    }

    static void checkInterrupted() {
        if (Thread.currentThread().isInterrupted()) throw new CancellationException();
    }

    private static String text(XMLStreamReader xml, String field) throws XMLStreamException {
        xml.nextTag();
        xml.require(START_ELEMENT, null, field);
        boolean message = field.equals("request") || field.equals("response");
        if (message && !"true".equals(xml.getAttributeValue(null, "base64"))) {
            throw new XMLStreamException("Expected Base64 messages");
        }
        int limit = message ? ENCODED_LIMIT : TEXT_LIMIT;
        StringBuilder result = new StringBuilder();
        while (xml.hasNext()) {
            checkInterrupted();
            switch (xml.next()) {
                case END_ELEMENT -> { return result.toString(); }
                case CHARACTERS, CDATA, SPACE -> {
                    if (xml.getTextLength() > limit - result.length()) {
                        throw new XMLStreamException("Size limit exceeded for " + field);
                    }
                    result.append(xml.getTextCharacters(), xml.getTextStart(), xml.getTextLength());
                }
                default -> throw new XMLStreamException("Unexpected content in " + field);
            }
        }
        throw new XMLStreamException("Truncated " + field);
    }

    private static String preview(String value, int max) {
        if (value.length() > max) value = value.substring(0, max) + "…";
        return value.replace('\n', ' ').replace('\r', ' ').replace('\t', ' ');
    }

    private static Capture item(XMLStreamReader xml, int position) throws XMLStreamException {
        String time = preview(text(xml, "time"), 64);
        text(xml, "url");
        String host = text(xml, "host");
        int port = Integer.parseInt(text(xml, "port"));
        boolean secure = switch (text(xml, "protocol")) {
            case "https" -> true;
            case "http" -> false;
            default -> throw new XMLStreamException("Unsupported protocol");
        };
        String method = preview(text(xml, "method"), 32);
        String path = preview(text(xml, "path"), 256);
        text(xml, "extension");
        byte[] request = Base64.getDecoder().decode(text(xml, "request"));
        String status = preview(text(xml, "status"), 8);
        int length = Integer.parseInt(text(xml, "responselength"));
        text(xml, "mimetype");
        byte[] response = Base64.getDecoder().decode(text(xml, "response"));
        String notes = text(xml, "comment");
        xml.nextTag();
        xml.require(END_ELEMENT, null, "item");
        if (host.isBlank() || host.length() > 1024 || host.chars().anyMatch(Character::isISOControl)
                || port < 1 || port > 65535 || request.length == 0 || response.length != length) {
            throw new XMLStreamException("Invalid destination or message length");
        }
        var origin = ORIGIN.matcher(notes);
        boolean caido = origin.find();
        String id = caido ? preview(origin.group(1), 24) : "—";
        String source = caido ? preview(origin.group(2), 32) : "other";
        int finding = notes.indexOf("\nFinding ");
        String labels = finding < 0 ? notes : notes.substring(0, finding);
        boolean replay = source.equals("replay") || (caido && REPLAY.matcher(labels).find());
        var row = new Row(position, id, source, replay, time, method, preview(host, 128), path,
                response.length == 0 ? "—" : status, length);
        return new Capture(row, host, port, secure, request, response, notes);
    }
}
