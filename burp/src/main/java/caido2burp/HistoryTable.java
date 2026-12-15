package caido2burp;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import javax.swing.JTable;
import javax.swing.ListSelectionModel;
import javax.swing.table.AbstractTableModel;
import javax.swing.table.DefaultTableCellRenderer;

final class HistoryTable extends JTable {
    private static final class Model extends AbstractTableModel {
        private static final String[] COLUMNS = {"Caido ID", "Time", "Source", "Method", "Host", "Path", "Status", "Bytes"};
        private List<Items.Row> rows = List.of();

        public int getRowCount() { return rows.size(); }
        public int getColumnCount() { return COLUMNS.length; }
        public String getColumnName(int index) { return COLUMNS[index]; }

        public Object getValueAt(int row, int column) {
            var item = rows.get(row);
            return switch (column) {
                case 0 -> item.id();
                case 1 -> item.time();
                case 2 -> item.proxy() ? "Proxy" : item.source();
                case 3 -> item.method();
                case 4 -> item.host();
                case 5 -> item.path();
                case 6 -> item.status();
                case 7 -> item.bytes();
                default -> throw new IndexOutOfBoundsException(column);
            };
        }
    }

    private final Model model;

    HistoryTable() {
        this(new Model());
    }

    private HistoryTable(Model model) {
        super(model);
        this.model = model;
        setFillsViewportHeight(true);
        setSelectionMode(ListSelectionModel.MULTIPLE_INTERVAL_SELECTION);
        setAutoResizeMode(AUTO_RESIZE_LAST_COLUMN);
        int[] widths = {72, 205, 85, 74, 160, 250, 62, 82};
        for (int i = 0; i < widths.length; i++) getColumnModel().getColumn(i).setPreferredWidth(widths[i]);
        var renderer = new DefaultTableCellRenderer();
        renderer.putClientProperty("html.disable", Boolean.TRUE);
        setDefaultRenderer(Object.class, renderer);
        getAccessibleContext().setAccessibleName("Captured HTTP requests");
    }

    void display(List<Items.Row> rows) {
        clearSelection();
        model.rows = rows;
        model.fireTableDataChanged();
    }

    Set<Integer> positions() {
        var selected = new HashSet<Integer>();
        for (int row : getSelectedRows()) selected.add(model.rows.get(convertRowIndexToModel(row)).position());
        return selected;
    }
}
