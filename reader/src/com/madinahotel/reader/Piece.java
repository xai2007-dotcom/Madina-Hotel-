package com.madinahotel.reader;

/** One text on the screen and where it is. */
final class Piece {
  final String text, view;
  final int left, top, right, bottom;

  Piece(String text, String view, int left, int top, int right, int bottom) {
    this.text = text; this.view = view; this.left = left; this.top = top; this.right = right; this.bottom = bottom;
  }

  boolean sameRow(Piece o) {
    int shared = Math.min(bottom, o.bottom) - Math.max(top, o.top);
    return shared * 2 > Math.min(bottom - top, o.bottom - o.top);
  }
}
