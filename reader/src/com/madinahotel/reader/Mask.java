package com.madinahotel.reader;

import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Hides names, phone numbers and addresses. Words of the menu and of the apps' own buttons stay, every other word keeps
 * only its shape: "Rahul's 8th order" becomes "Aaaaa'a 9aa order". Dish lines stay as they are.
 */
final class Mask {
  private static final Pattern WORD = Pattern.compile("\\p{L}[\\p{L}\\p{M}]*");

  static String hide(String text, Set<String> known) {
    StringBuilder out = new StringBuilder();
    for (String line : text.split("\n")) {
      if (out.length() > 0) out.append(" / ");
      String[] parts = line.split("\\|");
      for (int i = 0; i < parts.length; i++) out.append(i > 0 ? " | " : "").append(one(parts[i].trim(), known));
    }
    return out.toString();
  }

  private static String one(String s, Set<String> known) {
    String longDigits = s.replaceAll("\\d(?=\\d{4})", "9");
    if (Parser.QTY_FIRST.matcher(s).matches() || Parser.QTY_LAST.matcher(s).matches()) return longDigits;
    Matcher m = WORD.matcher(s);
    boolean unknown = false;
    StringBuffer out = new StringBuffer();
    while (m.find()) {
      String w = m.group();
      if (known.contains(w.toLowerCase())) { m.appendReplacement(out, Matcher.quoteReplacement(w)); continue; }
      unknown = true;
      m.appendReplacement(out, w.replaceAll("\\p{Lu}", "A").replaceAll("[^A]", "a"));
    }
    m.appendTail(out);
    // Only an order number may keep its last four digits. A long number elsewhere may be a phone.
    if (unknown || !Parser.ID.matcher(s).find() && s.replaceAll("\\D", "").length() > 6) return out.toString().replaceAll("\\d", "9");
    return out.toString().replaceAll("\\d(?=[\\d ]{4})", "9");
  }
}
