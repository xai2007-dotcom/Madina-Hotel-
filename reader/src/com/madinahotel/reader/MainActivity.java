package com.madinahotel.reader;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

public class MainActivity extends Activity {
  private static final int GREEN = 0xff073b32, SOFT = 0xff4d5f58, INK = 0xff14241f, GOOD = 0xff0b6b45, BAD = 0xff9a4b00, GOLD = 0xfffbd38d;
  private LinearLayout page;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().setStatusBarColor(GREEN);
    page = column(0);
    ScrollView scroll = new ScrollView(this);
    scroll.setBackgroundColor(0xfff3f5ef);
    scroll.addView(page);
    setContentView(scroll);
  }

  @Override protected void onResume() {
    super.onResume();
    Store.of(this).changed = this::draw;
    draw();
  }

  @Override protected void onPause() {
    Store.of(this).changed = null;
    super.onPause();
  }

  private void draw() {
    Store store = Store.of(this);
    page.removeAllViews();
    boolean notes = allowed("enabled_notification_listeners", Notifications.class), screen = allowed("enabled_accessibility_services", Screen.class);

    LinearLayout top = column(18);
    top.setBackgroundColor(GREEN);
    top.addView(text("Order Reader", 24, GOLD, true));
    top.addView(text("Madina Hotel, test version 1", 15, Color.WHITE, false));
    page.addView(top);

    LinearLayout body = column(16);
    page.addView(body);
    LinearLayout state = card(body, notes && screen ? 0xffe2f1e8 : 0xfffdeecb);
    state.addView(text(notes && screen ? "● Chalu hai" : "● Abhi band hai", 19, notes && screen ? GOOD : BAD, true));
    state.addView(text(notes && screen ? "Ab Swiggy ya Zomato app kholo. Jo order dikhega woh neeche aa jayega."
      : "Neeche ki dono permission do, tabhi order padhega.", 15, INK, false));

    if (!notes || !screen) {
      LinearLayout ask = card(body, Color.WHITE);
      ask.addView(text("Permission", 18, INK, true));
      ask.addView(text(getString(R.string.screen_about), 14, SOFT, false));
      if (!notes) ask.addView(button("1. Notification padhne do", true, v -> open(new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"))));
      else ask.addView(text("✓ Notification", 15, GOOD, true));
      if (!screen) ask.addView(button("2. Screen padhne do", true, v -> open(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))));
      else ask.addView(text("✓ Screen", 15, GOOD, true));
      ask.addView(text("Phone \"Restricted setting\" bole to: neeche ka button dabao, upar ⋮ dabao, \"Allow restricted settings\" chuno, phir wapas aakar permission do.", 14, SOFT, false));
      ask.addView(button("App info kholo", false, v -> open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())))));
    }

    if (!store.installed(Store.SWIGGY) && !store.installed(Store.ZOMATO))
      card(body, 0xfffdeecb).addView(text("Is phone mein Swiggy Partner ya Zomato Restaurant Partner app nahi mili. Reader usi phone par lagao jisme woh chalti hain.", 15, BAD, false));

    int good = 0;
    for (Order o : store.orders) if (o.problem() == null) good++;
    LinearLayout list = card(body, Color.WHITE);
    list.addView(text("Padhe hue orders", 18, INK, true));
    list.addView(text(store.orders.isEmpty() ? "Abhi koi order nahi padha." : "Poore: " + good + ", Check karo: " + (store.orders.size() - good), 15, SOFT, false));
    for (Order o : store.orders) {
      View line = new View(this);
      line.setBackgroundColor(0xffe2e6df);
      LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, dp(1));
      p.setMargins(0, dp(12), 0, dp(10));
      list.addView(line, p);
      list.addView(text(o.app + " #" + o.ref() + (o.amount < 0 ? "" : "   " + Store.money(o.amount)), 17, INK, true));
      list.addView(text(Store.time(o.seen) + (o.status.isEmpty() ? "" : ", " + o.status) + (o.note ? ", note bhi hai" : ""), 13, SOFT, false));
      if (!o.items.isEmpty()) list.addView(text(Store.dishes(o), 16, INK, false));
      list.addView(o.problem() == null ? text("✓ Poora padha", 14, GOOD, true) : text("Check karo: " + o.problem(), 14, BAD, true));
    }

    LinearLayout end = card(body, Color.WHITE);
    end.addView(text("Yeh test version kuch bhejta nahi. Isme internet ki permission hi nahi hai.", 14, SOFT, false));
    end.addView(text("Report mein order number, dishes aur amount hote hain. Customer ke naam, phone number aur address chhupa diye jaate hain, phir bhi bhejne se pehle ek nazar dekh lo.", 14, SOFT, false));
    end.addView(button("Report dekho aur bhejo", true, v -> report()));
    end.addView(button("Sab mitao", false, v -> new AlertDialog.Builder(this).setMessage("Padhe hue saare orders is phone se mita dein?")
      .setPositiveButton("Mitao", (d, w) -> store.clear()).setNegativeButton("Rehne do", null).show()));
  }

  private void report() {
    String text = Store.of(this).report();
    new AlertDialog.Builder(this).setTitle("Report").setMessage(text).setNegativeButton("Band karo", null)
      .setPositiveButton("Bhejo", (d, w) -> open(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), "Report bhejo"))).show();
  }

  private boolean allowed(String setting, Class<?> service) {
    String on = Settings.Secure.getString(getContentResolver(), setting);
    if (on != null) for (String s : on.split(":")) if (new ComponentName(this, service).equals(ComponentName.unflattenFromString(s))) return true;
    return false;
  }

  private void open(Intent i) {
    try { startActivity(i); } catch (ActivityNotFoundException e) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
  }

  private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }

  private LinearLayout column(int pad) {
    LinearLayout l = new LinearLayout(this);
    l.setOrientation(LinearLayout.VERTICAL);
    l.setPadding(dp(pad), dp(pad), dp(pad), dp(pad));
    return l;
  }

  private LinearLayout card(LinearLayout in, int color) {
    LinearLayout l = column(16);
    GradientDrawable g = new GradientDrawable();
    g.setColor(color);
    g.setCornerRadius(dp(14));
    l.setBackground(g);
    LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2);
    p.setMargins(0, 0, 0, dp(14));
    in.addView(l, p);
    return l;
  }

  private TextView text(String s, int size, int color, boolean bold) {
    TextView t = new TextView(this);
    t.setText(s);
    t.setTextSize(size);
    t.setTextColor(color);
    t.setPadding(0, dp(2), 0, dp(2));
    if (bold) t.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
    return t;
  }

  private Button button(String s, boolean main, View.OnClickListener tap) {
    Button b = new Button(this);
    b.setText(s);
    b.setAllCaps(false);
    b.setTextSize(16);
    b.setMinHeight(dp(50));
    b.setGravity(Gravity.CENTER);
    b.setTextColor(main ? Color.WHITE : GREEN);
    b.setStateListAnimator(null);
    GradientDrawable g = new GradientDrawable();
    g.setColor(main ? GREEN : Color.WHITE);
    g.setStroke(dp(1), GREEN);
    g.setCornerRadius(dp(10));
    b.setBackground(g);
    b.setOnClickListener(tap);
    LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2);
    p.setMargins(0, dp(8), 0, dp(4));
    b.setLayoutParams(p);
    return b;
  }
}
