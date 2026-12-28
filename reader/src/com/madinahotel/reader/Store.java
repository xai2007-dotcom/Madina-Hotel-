package com.madinahotel.reader;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** What was read, kept on this phone only. Both services and the screen use it on the main thread. */
final class Store {
  static final String SWIGGY = "in.swiggy.partnerapp", ZOMATO = "com.application.services.partner";
  private static final int MAX_ORDERS = 60, MAX_SAMPLES = 14;
  private static Store one;

  final List<Order> orders = new ArrayList<>();
  /** Screens and notifications with names, numbers and addresses hidden. They show how the apps write an order. */
  private final List<String> samples = new ArrayList<>(), shapes = new ArrayList<>();
  private final Context context;
  private final SharedPreferences prefs;
  private final Set<String> known = new HashSet<>();
  Runnable changed;

  static Store of(Context c) {
    if (one == null) one = new Store(c.getApplicationContext());
    return one;
  }

  private Store(Context c) {
    context = c;
    prefs = c.getSharedPreferences("read", Context.MODE_PRIVATE);
    try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getAssets().open("words.txt"), "UTF-8"))) {
      for (String line; (line = r.readLine()) != null; ) Collections.addAll(known, line.trim().toLowerCase().split("\\s+"));
    } catch (IOException e) { /* without the list every word is hidden */ }
    try {
      JSONArray list = new JSONArray(prefs.getString("orders", "[]"));
      for (int i = 0; i < list.length(); i++) orders.add(order(list.getJSONObject(i)));
      list = new JSONArray(prefs.getString("samples", "[]"));
      for (int i = 0; i < list.length(); i++) samples.add(list.getString(i));
      list = new JSONArray(prefs.getString("shapes", "[]"));
      for (int i = 0; i < list.length(); i++) shapes.add(list.getString(i));
    } catch (JSONException e) { orders.clear(); samples.clear(); shapes.clear(); }
  }

  static String appOf(String pkg) { return SWIGGY.equals(pkg) ? "Swiggy" : ZOMATO.equals(pkg) ? "Zomato" : null; }

  void add(String app, String kind, List<Piece> pieces) {
    boolean news = false;
    for (Order o : Parser.read(app, pieces)) news |= put(o);
    news |= sample(app, kind, pieces);
    if (!news) return;
    save();
    if (changed != null) changed.run();
  }

  /** Order numbers can repeat after some days, so only orders of the same day are the same order. */
  private boolean put(Order o) {
    long now = System.currentTimeMillis();
    for (Order old : orders) {
      if (!old.same(o) || !day(old.seen).equals(day(now))) continue;
      String before = text(old);
      old.learn(o);
      return !text(old).equals(before);
    }
    o.seen = now;
    orders.add(0, o);
    while (orders.size() > MAX_ORDERS) orders.remove(orders.size() - 1);
    return true;
  }

  private boolean sample(String app, String kind, List<Piece> pieces) {
    StringBuilder text = new StringBuilder();
    Set<String> parts = new HashSet<>();
    int n = 0;
    for (Piece p : pieces) {
      String safe = Mask.hide(p.text, known);
      if (safe.length() > 240) safe = safe.substring(0, 240) + "~";
      if (n++ < 90) text.append(p.left).append(',').append(p.top).append(' ').append(p.view).append(" \"").append(safe).append("\"\n");
      // The same screen with other dishes and numbers is not a new example.
      parts.add(Parser.QTY_FIRST.matcher(p.text).matches() || Parser.QTY_LAST.matcher(p.text).matches() ? "dish" : safe.replaceAll("\\d+", "9").replaceAll("\\p{L}+", "a"));
    }
    if (n == 0) return false;
    List<String> sorted = new ArrayList<>(parts);
    Collections.sort(sorted);
    String shape = app + kind + sorted.hashCode();
    if (shapes.contains(shape)) return false;
    shapes.add(0, shape);
    samples.add(0, "--- " + app + " " + kind + " " + time(System.currentTimeMillis()) + "\n" + text);
    while (samples.size() > MAX_SAMPLES) { samples.remove(samples.size() - 1); shapes.remove(shapes.size() - 1); }
    return true;
  }

  private void save() {
    JSONArray list = new JSONArray();
    try { for (Order o : orders) list.put(json(o)); } catch (JSONException e) { return; }
    prefs.edit().putString("orders", list.toString()).putString("samples", new JSONArray(samples).toString()).putString("shapes", new JSONArray(shapes).toString()).apply();
  }

  void clear() {
    orders.clear(); samples.clear(); shapes.clear();
    prefs.edit().clear().apply();
    if (changed != null) changed.run();
  }

  String report() {
    StringBuilder s = new StringBuilder("Madina Order Reader, test 1\n" + Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE
      + "\nSwiggy " + version(SWIGGY) + ", Zomato " + version(ZOMATO) + "\n\nORDERS\n");
    for (Order o : orders) s.append(time(o.seen)).append(' ').append(text(o)).append('\n');
    s.append("\nSCREENS\n");
    for (String x : samples) s.append(x);
    return s.toString();
  }

  private String version(String pkg) {
    try { return context.getPackageManager().getPackageInfo(pkg, 0).versionName; } catch (PackageManager.NameNotFoundException e) { return "nahi hai"; }
  }

  boolean installed(String pkg) { return !version(pkg).equals("nahi hai"); }

  static String dishes(Order o) {
    StringBuilder s = new StringBuilder();
    for (Order.Item i : o.items) s.append(s.length() > 0 ? "\n" : "").append(i.qty).append(" × ").append(i.name);
    return s.toString();
  }

  static String money(double n) { return "₹" + (n == Math.rint(n) ? String.valueOf((long) n) : String.format(Locale.US, "%.2f", n)); }

  static String time(long at) { return new SimpleDateFormat("d MMM, h:mm a", Locale.ENGLISH).format(new Date(at)); }

  private static String day(long at) {
    Calendar c = Calendar.getInstance();
    c.setTimeInMillis(at);
    return c.get(Calendar.YEAR) + "-" + c.get(Calendar.DAY_OF_YEAR);
  }

  private static String text(Order o) {
    return o.app + " #" + o.ref() + " " + o.status + " " + (o.amount < 0 ? "?" : money(o.amount)) + " [" + dishes(o).replace("\n", ", ") + "]"
      + (o.cut ? " cut" : "") + (o.note ? " note" : "") + (o.problem() == null ? " OK" : " CHECK");
  }

  private static JSONObject json(Order o) throws JSONException {
    JSONArray items = new JSONArray();
    for (Order.Item i : o.items) items.put(new JSONObject().put("name", i.name).put("qty", i.qty));
    return new JSONObject().put("app", o.app).put("id", o.id).put("items", items).put("amount", o.amount).put("status", o.status)
      .put("cut", o.cut).put("note", o.note).put("seen", o.seen);
  }

  private static Order order(JSONObject j) throws JSONException {
    Order o = new Order(j.getString("app"), j.getString("id"));
    JSONArray items = j.getJSONArray("items");
    for (int i = 0; i < items.length(); i++) o.items.add(new Order.Item(items.getJSONObject(i).getString("name"), items.getJSONObject(i).getInt("qty")));
    o.amount = j.getDouble("amount"); o.status = j.getString("status"); o.cut = j.getBoolean("cut"); o.note = j.getBoolean("note"); o.seen = j.getLong("seen");
    return o;
  }
}
