package com.madinahotel.fake;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** Shows the texts it is started with. Rows are split by ;; and texts in a row by ::. "notify" posts a notification. */
public class Orders extends Activity {
  private int seconds = 600;

  @Override protected void onCreate(Bundle b) { super.onCreate(b); show(getIntent()); }
  @Override protected void onNewIntent(Intent i) { show(i); }

  private void show(Intent i) {
    String note = i.getStringExtra("notify"), rows = i.getStringExtra("rows");
    if (note != null) {
      NotificationManager m = getSystemService(NotificationManager.class);
      m.createNotificationChannel(new NotificationChannel("orders", "Orders", NotificationManager.IMPORTANCE_HIGH));
      m.notify(1, new Notification.Builder(this, "orders").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("New order").setContentText(note).build());
    }
    LinearLayout page = new LinearLayout(this);
    page.setOrientation(LinearLayout.VERTICAL);
    if (rows != null) for (String row : rows.split(";;")) {
      LinearLayout line = new LinearLayout(this);
      for (String t : row.split("::")) {
        TextView v = new TextView(this);
        v.setText(t);
        v.setTextSize(17);
        v.setPadding(20, 14, 20, 14);
        line.addView(v);
      }
      page.addView(line);
    }
    TextView clock = new TextView(this);
    page.addView(clock);
    Handler h = new Handler();
    h.post(new Runnable() { public void run() { clock.setText("Mark Ready in " + seconds / 60 + ":" + seconds-- % 60); h.postDelayed(this, 1000); } });
    ScrollView s = new ScrollView(this);
    s.addView(page);
    setContentView(s);
  }
}
