package com.madinahotel.reader;

import java.util.ArrayList;
import java.util.List;

final class Order {
  static final class Item {
    String name; int qty;
    Item(String name, int qty) { this.name = name; this.qty = qty; }
  }

  final String app;
  /** All digits that were on the screen. Lists may show only the last four. */
  String id;
  final List<Item> items = new ArrayList<>();
  /** In rupees, or -1 when it was not seen. */
  double amount = -1;
  String status = "";
  /** The screen said there is more than it showed. */
  boolean cut;
  boolean note;
  long seen;

  Order(String app, String id) { this.app = app; this.id = id; }

  String ref() { return id.length() > 4 ? id.substring(id.length() - 4) : id; }

  /** Why this order cannot be trusted yet, or null when everything was read. */
  String problem() {
    if (items.isEmpty()) return "Dishes nahi dikhi. Order kholo.";
    if (cut) return "Poora order nahi dikha. + MORE dabao ya order kholo.";
    if (amount < 0) return "Amount nahi dikha. Order kholo.";
    return null;
  }

  boolean same(Order o) { return app.equals(o.app) && (id.endsWith(o.id) || o.id.endsWith(id)); }

  /** Takes over what a newer look at the same order shows, but never swaps a full reading for a partial one. */
  void learn(Order o) {
    if (o.id.length() > id.length()) id = o.id;
    if (!o.status.isEmpty()) status = o.status;
    note |= o.note;
    boolean better = o.problem() == null || (problem() != null && o.items.size() >= items.size());
    if (!better) return;
    if (!o.items.isEmpty()) {
      items.clear();
      items.addAll(o.items);
      cut = o.cut;
    }
    if (o.amount >= 0) amount = o.amount;
  }
}
