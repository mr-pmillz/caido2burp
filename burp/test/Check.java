package caido2burp;

import java.nio.file.Path;

public final class Check {
    public static void main(String[] args) throws Exception {
        for (String name : args) {
            long[] totals = new long[4];
            int count = Items.read(Path.of(name), item -> {
                totals[0] += item.request().length;
                totals[1] += item.response().length;
                if (item.response().length > 0) totals[2]++;
                if (item.replay()) totals[3]++;
            });
            System.out.printf("%d requests (%d bytes), %d responses (%d bytes), %d Replay items%n",
                    count, totals[0], totals[2], totals[1], totals[3]);
        }
    }
}
