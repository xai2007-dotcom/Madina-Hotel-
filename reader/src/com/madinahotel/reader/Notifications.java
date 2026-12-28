package com.madinahotel.reader;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** Reads the partner apps' notifications, also while they are in the background. */
public class Notifications extends NotificationListenerService {
  @Override public void onNotificationPosted(StatusBarNotification n) {
    String app = Store.appOf(n.getPackageName());
    if (app == null) return;
    Bundle x = n.getNotification().extras;
    Set<String> texts = new LinkedHashSet<>();
    for (String key : new String[] {Notification.EXTRA_TITLE, Notification.EXTRA_TEXT, Notification.EXTRA_BIG_TEXT, Notification.EXTRA_SUB_TEXT}) add(texts, x.getCharSequence(key));
    CharSequence[] lines = x.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
    if (lines != null) for (CharSequence line : lines) add(texts, line);
    List<Piece> pieces = new ArrayList<>();
    for (String t : texts) pieces.add(new Piece(t, "", 0, pieces.size() * 10, 100, pieces.size() * 10 + 9));
    if (!pieces.isEmpty()) Store.of(this).add(app, "notification", pieces);
  }

  private static void add(Set<String> to, CharSequence text) { if (text != null && text.toString().trim().length() > 0) to.add(text.toString().trim()); }
}
