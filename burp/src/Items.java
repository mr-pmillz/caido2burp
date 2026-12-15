package caido2burp;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.function.Consumer;
import javax.xml.XMLConstants;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;

import static javax.xml.stream.XMLStreamConstants.END_ELEMENT;
import static javax.xml.stream.XMLStreamConstants.START_ELEMENT;

final class Items {
    record Capture(String host, int port, boolean secure, byte[] request, byte[] response, String notes) {
        boolean replay() {
            return notes.matches("(?s)Caido #[0-9]+ · replay · .*") ||
                    (notes.startsWith("Caido #") && notes.contains("\nReplay "));
        }
    }

    static int read(Path path, Consumer<Capture> accept) throws IOException, XMLStreamException {
        XMLInputFactory factory = XMLInputFactory.newDefaultFactory();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        factory.setProperty(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        try (var input = Files.newInputStream(path)) {
            XMLStreamReader xml = factory.createXMLStreamReader(input);
            try {
                while (xml.hasNext() && xml.next() != START_ELEMENT) {}
                xml.require(START_ELEMENT, null, "items");
                int count = 0;
                while (xml.nextTag() == START_ELEMENT) {
                    xml.require(START_ELEMENT, null, "item");
                    accept.accept(item(xml));
                    count++;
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

    private static String text(XMLStreamReader xml, String field) throws XMLStreamException {
        xml.nextTag();
        xml.require(START_ELEMENT, null, field);
        if ((field.equals("request") || field.equals("response")) &&
                !"true".equals(xml.getAttributeValue(null, "base64"))) {
            throw new XMLStreamException("Expected Base64 messages");
        }
        return xml.getElementText();
    }

    private static Capture item(XMLStreamReader xml) throws XMLStreamException {
        text(xml, "time");
        text(xml, "url");
        String host = text(xml, "host");
        int port = Integer.parseInt(text(xml, "port"));
        boolean secure = switch (text(xml, "protocol")) {
            case "https" -> true;
            case "http" -> false;
            default -> throw new XMLStreamException("Unsupported protocol");
        };
        text(xml, "method");
        text(xml, "path");
        text(xml, "extension");
        byte[] request = Base64.getDecoder().decode(text(xml, "request"));
        text(xml, "status");
        int length = Integer.parseInt(text(xml, "responselength"));
        text(xml, "mimetype");
        byte[] response = Base64.getDecoder().decode(text(xml, "response"));
        String notes = text(xml, "comment");
        xml.nextTag();
        xml.require(END_ELEMENT, null, "item");
        if (host.isBlank() || port < 1 || port > 65535 || request.length == 0 || response.length != length) {
            throw new XMLStreamException("Invalid destination or message length");
        }
        return new Capture(host, port, secure, request, response, notes);
    }
}
