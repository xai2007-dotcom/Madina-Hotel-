package com.madinahotel.reader;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Finds orders in the texts of a screen. Plain Java, so it is tested without a phone. */
final class Parser {
  private static final int I = Pattern.CASE_INSENSITIVE;
  static final Pattern ID = Pattern.compile("^(?:new\\s+)?(?:order\\s*)?(?:id\\s*[:#]?\\s*#?|#)\\s*(\\d[\\d ]{2,}\\d|\\d{3})\\b", I);
  private static final Pattern LAST4 = Pattern.compile("^\\d{4}$");
  private static final Pattern MONEY = Pattern.compile("(?:₹|\\brs\\.?|\\binr)\\s*([\\d,]+(?:\\.\\d{1,2})?)", I);
  private static final Pattern MONEY_ONLY = Pattern.compile("^(?:₹|rs\\.?|inr)\\s*[\\d,]+(?:\\.\\d{1,2})?$", I);
  private static final Pattern TOTAL = Pattern.compile("^(?:grand |order |net |final )?(?:total|bill)\\b(?! item)", I);
  private static final Pattern PART_TOTAL = Pattern.compile("^(?:item|sub)[ -]?total\\b", I);
  static final Pattern QTY_FIRST = Pattern.compile("^(\\d{1,3})\\s*[x×*]\\s*(?=.*\\p{L}{2})(.+)$", I);
  private static final Pattern QTY_ONLY = Pattern.compile("^(\\d{1,3})\\s*[x×]$", I);
  private static final Pattern QTY_AFTER = Pattern.compile("^[x×]\\s*(\\d{1,3})$", I);
  static final Pattern QTY_LAST = Pattern.compile("^(?=.*\\p{L}{2})(.+?)\\s*[x×]\\s*(\\d{1,3})\\s*(\\.{2,}|…)?$", I);
  private static final Pattern MORE = Pattern.compile("^\\+\\s*(?:\\d+\\s*)?more\\b.*|^(?:view|see|show) (?:more|all|full)\\b.*|^\\+\\s*\\d+ items?$", I);
  private static final Pattern SIZE = Pattern.compile("^\\(?(half|full|quarter)(?: plate)?\\)?$", I);
  private static final Pattern STATUS = Pattern.compile("^(new|preparing|ready|picked up|delivered|cancelled|canceled|rejected|accepted|completed|out for delivery)$", I);
  private static final Pattern NOTE = Pattern.compile("\\b(?:instructions?|note|comments?|requests?)\\b", I);

  private final String app;
  private final List<Order> found = new ArrayList<>();
  private Order now;
  private Piece idAt, itemAt, qtyAt, totalAt, before;
  private String beforeText = "";
  private int qty;
  private boolean finalAmount;

  private Parser(String app) { this.app = app; }

  static List<Order> read(String app, List<Piece> pieces) {
    Parser p = new Parser(app);
    for (Piece piece : pieces) for (String part : piece.text.split("[\\n|]")) if (!part.trim().isEmpty()) p.take(part.trim(), piece);
    return p.found;
  }

  private void take(String s, Piece at) {
    if (!order(s, at) && now != null) detail(s, at);
    before = at;
    beforeText = s;
  }

  private boolean order(String s, Piece at) {
    Matcher m = ID.matcher(s);
    if (m.find()) {
      now = new Order(app, m.group(1).replace(" ", ""));
      found.add(now);
      idAt = at;
      itemAt = qtyAt = totalAt = null;
      finalAmount = false;
      return true;
    }
    // Zomato writes the last four digits in bold, which can be a text of its own.
    if (now != null && idAt != null && before == idAt && at.sameRow(idAt) && now.items.isEmpty() && LAST4.matcher(s).matches() && !now.id.endsWith(s)) {
      now.id += s;
      return true;
    }
    return false;
  }

  private void detail(String s, Piece at) {
    if (MORE.matcher(s).matches()) { now.cut = true; return; }
    if (STATUS.matcher(s).matches()) { now.status = s.toLowerCase(); return; }
    Matcher money = MONEY.matcher(s);
    boolean total = TOTAL.matcher(s).find(), part = PART_TOTAL.matcher(s).find();
    if (total || part) {
      if (money.find()) amount(money.group(1), total);
      else if (total) totalAt = at;
      return;
    }
    if (MONEY_ONLY.matcher(s).matches()) {
      money.find();
      if (totalAt != null && at.sameRow(totalAt)) { amount(money.group(1), true); totalAt = null; }
      else if (itemAt == null) amount(money.group(1), false); // before the dishes it is the order's, beside a dish it is the dish's
      return;
    }
    Matcher m = QTY_FIRST.matcher(s);
    if (m.matches()) {
      for (String one : s.split(",\\s*(?=\\d{1,3}\\s*[x×]\\s)")) {
        m = QTY_FIRST.matcher(one);
        if (m.matches()) item(m.group(2), m.group(1), at);
      }
      return;
    }
    m = QTY_ONLY.matcher(s);
    if (m.matches()) { qty = Integer.parseInt(m.group(1)); qtyAt = at; return; }
    if (qtyAt != null && at.sameRow(qtyAt)) { item(s, String.valueOf(qty), at); qtyAt = null; return; }
    m = QTY_AFTER.matcher(s);
    if (m.matches()) { if (before != null && at.sameRow(before)) item(beforeText, m.group(1), at); return; }
    if (list(s, at)) return;
    m = SIZE.matcher(s);
    if (m.matches() && itemAt != null) {
      Order.Item last = now.items.get(now.items.size() - 1);
      String size = m.group(1).substring(0, 1).toUpperCase() + m.group(1).substring(1).toLowerCase();
      if (!last.name.toLowerCase().contains(size.toLowerCase())) last.name += " (" + size + ")";
      return;
    }
    if (NOTE.matcher(s).find()) now.note = true;
  }

  /** "Veg Pulao x 1, Dal Fry x 2...". A name may hold a comma, so a part without a number belongs to the next one. */
  private boolean list(String s, Piece at) {
    List<Order.Item> items = new ArrayList<>();
    String open = "";
    boolean cut = false;
    for (String part : s.split(",")) {
      open = open.isEmpty() ? part.trim() : open + ", " + part.trim();
      Matcher m = QTY_LAST.matcher(open);
      if (!m.matches()) continue;
      items.add(new Order.Item(m.group(1), Integer.parseInt(m.group(2))));
      cut |= m.group(3) != null;
      open = "";
    }
    if (items.isEmpty()) return false;
    for (Order.Item i : items) item(i.name, String.valueOf(i.qty), at);
    now.cut |= cut || !open.isEmpty();
    return true;
  }

  private void item(String name, String qty, Piece at) {
    Matcher price = MONEY.matcher(name);
    if (price.find()) name = name.substring(0, price.start());
    name = name.trim();
    int n = Integer.parseInt(qty);
    if (n == 0 || name.isEmpty()) return;
    if (name.endsWith("…") || name.endsWith("..")) now.cut = true;
    now.items.add(new Order.Item(name, n));
    itemAt = at;
  }

  private void amount(String text, boolean isFinal) {
    if (finalAmount && !isFinal) return;
    try { now.amount = Double.parseDouble(text.replace(",", "")); finalAmount = isFinal; } catch (NumberFormatException e) { /* "₹," is not an amount */ }
  }
}
