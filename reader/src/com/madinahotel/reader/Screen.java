package com.madinahotel.reader;

import android.accessibilityservice.AccessibilityService;
import android.graphics.Rect;
import android.os.Handler;
import android.os.Looper;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.ArrayList;
import java.util.List;

/** Reads the texts of a partner app while it is open. It never presses anything. */
public class Screen extends AccessibilityService {
  private final Handler later = new Handler(Looper.getMainLooper());
  private boolean waiting;
  private int last;

  // A countdown changes the screen every second, so look at a steady pace instead of waiting for calm.
  @Override public void onAccessibilityEvent(AccessibilityEvent event) {
    if (waiting || event.getPackageName() == null || Store.appOf(event.getPackageName().toString()) == null) return;
    waiting = true;
    later.postDelayed(this::look, 700);
  }

  private void look() {
    waiting = false;
    AccessibilityNodeInfo root = getRootInActiveWindow();
    if (root == null || root.getPackageName() == null) return;
    String app = Store.appOf(root.getPackageName().toString());
    if (app == null) return;
    List<Piece> pieces = new ArrayList<>();
    collect(root, pieces, 0, new int[] {2500});
    int now = 0;
    for (Piece p : pieces) now = now * 31 + p.text.hashCode();
    if (now == last) return;
    last = now;
    Store.of(this).add(app, "screen", pieces);
  }

  private static void collect(AccessibilityNodeInfo node, List<Piece> out, int depth, int[] left) {
    if (node == null || depth > 80 || left[0]-- <= 0) return;
    // What someone types is not the app's text.
    if (node.isEditable() || node.isPassword()) return;
    int before = out.size();
    add(node, node.getText(), out);
    for (int i = 0; i < node.getChildCount(); i++) collect(node.getChild(i), out, depth + 1, left);
    // A card may repeat its texts as one description. Use that only when there is nothing else.
    if (out.size() == before) add(node, node.getContentDescription(), out);
  }

  private static void add(AccessibilityNodeInfo node, CharSequence text, List<Piece> out) {
    if (text == null || text.toString().trim().isEmpty()) return;
    Rect r = new Rect();
    node.getBoundsInScreen(r);
    String id = node.getViewIdResourceName();
    out.add(new Piece(text.toString().trim(), id == null ? "" : id.substring(id.indexOf('/') + 1), r.left, r.top, r.right, r.bottom));
  }

  @Override public void onInterrupt() {}

  @Override public void onDestroy() {
    later.removeCallbacksAndMessages(null);
    super.onDestroy();
  }
}
