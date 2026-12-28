package com.madinahotel.reader;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;

/** Run by build.sh. The first two screens follow the pictures the partner apps show in the Play Store. */
public class ParserTest {
  static int checks;

  static void eq(Object got, Object want) {
    checks++;
    if (!String.valueOf(want).equals(String.valueOf(got))) throw new AssertionError("\n got  " + got + "\n want " + want);
  }

  /** Each string is a row, with | between texts next to each other. A row starting with ~ is one text that contains |. */
  static List<Piece> screen(String... rows) {
    List<Piece> out = new ArrayList<>();
    for (int y = 0; y < rows.length; y++) {
      String[] cells = rows[y].startsWith("~") ? new String[] {rows[y].substring(1)} : rows[y].split("\\|");
      for (int x = 0; x < cells.length; x++) out.add(new Piece(cells[x], "", x * 300, y * 60, x * 300 + 280, y * 60 + 50));
    }
    return out;
  }

  static String show(Order o) {
    StringBuilder s = new StringBuilder(o.app + " " + o.ref() + " " + o.status + " " + o.amount);
    for (Order.Item i : o.items) s.append(" [").append(i.qty).append(" ").append(i.name).append("]");
    return s + (o.note ? " note" : "") + (o.problem() == null ? "" : " !");
  }

  static String read(String app, String... rows) {
    List<String> s = new ArrayList<>();
    for (Order o : Parser.read(app, screen(rows))) s.add(show(o));
    return String.join(" // ", s);
  }

  public static void main(String[] a) {
    // Swiggy's list. The first order is longer than the list shows.
    eq(read("Swiggy", "3 Outlets Selected", "2 Online|1 Offline", "Preparing|2|Ready|Picked up|2",
        "#3412|PREPARING", "~1:20PM | ₹2855 | Panner Butter Masala x 1, Chicken Biriyani x 1, Coconut Pudding x 1....", "+ MORE", "NORTH STREET, 20TH MAIN, AIRPORT ROAD", "Mark Ready in 10:32",
        "#6738|PREPARING", "~1:24PM | ₹535 | Butter Masala Dosa x 1, Sweet Buttermilk x 2, Plain Dosa x 1", "DOSA PLAZA, SECTOR 7, HSR LAYOUT", "Mark Ready in 10:32"),
      "Swiggy 3412 preparing 2855.0 [1 Panner Butter Masala] [1 Chicken Biriyani] [1 Coconut Pudding] ! // Swiggy 6738 preparing 535.0 [1 Butter Masala Dosa] [2 Sweet Buttermilk] [1 Plain Dosa]");
    // Zomato's list.
    eq(read("Zomato", "Accepting orders", "All (2)|Preparing (2)|Ready (1)", "ID: 485776 4640|6:30 PM", "PREPARING|Martin's 8th order|Takeaway",
        "1 x Grilled Lamb Chops|₹30", "1 x Beer Battered Fries|₹10", "Total bill: ₹40|PAID", "ORDER READY (04:15)",
        "ID: 581425 |3562|6:35 PM", "PREPARING", "1 x Lamb Lasagne|₹30", "2 x Bruschetta|₹15", "Total bill:|₹1,245.50|PAID"),
      "Zomato 4640 preparing 40.0 [1 Grilled Lamb Chops] [1 Beer Battered Fries] // Zomato 3562 preparing 1245.5 [1 Lamb Lasagne] [2 Bruschetta]");
    // Other ways the same things may be written.
    eq(read("Swiggy", "Order #171234567890123", "2 x|Chicken Tandoori Biryani|₹160", "Half", "Tandoori Roti|x4|₹60", "1 x 7 Up (750 ml)|₹40", "Cooking instructions: kam mirchi", "Item total|₹260", "Grand Total|₹248"),
      "Swiggy 0123  248.0 [2 Chicken Tandoori Biryani (Half)] [4 Tandoori Roti] [1 7 Up (750 ml)] note");
    eq(read("Zomato", "New order ID: 7390", "1 x Butter Chicken, 2 x Campa (500 ml)", "Order total ₹365"), "Zomato 7390  365.0 [1 Butter Chicken] [2 Campa (500 ml)]");
    eq(read("Swiggy", "#4821", "~₹90 | Rice, Plain x 1, Dal Fry x"), "Swiggy 4821  90.0 [1 Rice, Plain] !");
    // Nothing to read, or only part of it.
    eq(read("Swiggy", "Business", "Sales|₹14,75,328", "348 Orders", "1 x nothing"), "");
    eq(read("Zomato", "ID: 1111 2222", "1 x Naan|₹30"), "Zomato 2222  -1.0 [1 Naan] !");
    eq(read("Zomato", "ID: 1111 2222", "Total bill: ₹30"), "Zomato 2222  30.0 !");

    // A full reading is kept when a shorter one follows, and replaces a cut one.
    Order first = Parser.read("Swiggy", screen("#0123", "~₹80 | A One x 1, Be Two x 1...", "+ MORE")).get(0);
    Order full = Parser.read("Swiggy", screen("Order #171234567890123", "1 x A One", "1 x Be Two", "1 x Ce Three", "Bill total ₹80")).get(0);
    eq(first.same(full), true);
    first.learn(full);
    eq(show(first), "Swiggy 0123  80.0 [1 A One] [1 Be Two] [1 Ce Three]");
    first.learn(Parser.read("Swiggy", screen("#0123|READY", "~₹80 | A One x 1...")).get(0));
    eq(show(first), "Swiggy 0123 ready 80.0 [1 A One] [1 Be Two] [1 Ce Three]");
    eq(first.same(new Order("Zomato", "0123")), false);

    HashSet<String> known = new HashSet<>(Arrays.asList("order", "id", "new", "from", "ready", "in", "mark", "call", "flat"));
    eq(Mask.hide("Rahul's 8th order", known), "Aaaaa'a 9aa order");
    eq(Mask.hide("Call 9820012345", known), "Call 9999999999");
    eq(Mask.hide("+91 98200 12345", known), "+99 99999 99999");
    eq(Mask.hide("Flat 302, Kumud Apartment", known), "Flat 999, Aaaaa Aaaaaaaaa");
    eq(Mask.hide("राहुल 98", known).matches("[a]+ 99"), true);
    eq(Mask.hide("ID: 485776 4640", known), "ID: 999999 4640");
    eq(Mask.hide("2 x Chicken Biryani", known), "2 x Chicken Biryani");
    eq(Mask.hide("Mark ready in 10:32", known), "Mark ready in 10:32");
    eq(Mask.hide("New order from Sara\nOrder #171234567890123", known), "New order from Aaaa / Order #999999999990123");
    System.out.println("Parser OK, " + checks + " checks");
  }
}
