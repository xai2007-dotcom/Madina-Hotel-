# Restaurant app blueprint

Pehla hissa batata hai ki app kya karta hai. Doosra hissa: isi se kisi dusre restaurant ka app kaise banega.

## 1. App ek nazar mein

**Kaun kya karta hai**

| Screen | Kaun kholta hai | Kaam |
|---|---|---|
| Owner | Email aur password | Kamai, counter sale, catering, bills, history, settings. Waiter aur Kitchen bhi khol sakta hai |
| Waiter | Naam aur PIN | Table ka order lena, ready order par ghanti, serve karna |
| Kitchen | Naam aur PIN | New → Preparing → Ready |
| Menu | Koi bhi | Sirf menu dekhna |
| Table QR | Customer | Apne phone se order. Owner on kare tabhi chalta hai |

**Table ka order**

```text
Waiter order leta hai → kitchen mein ghanti → Kitchen banata hai → Ready: waiter ke phone par ghanti → Serve
→ usi table ke naye order usi bill mein → Owner: Print bill → khana ho gaya → Settle bill → paisa mila, mode chuno → Print receipt → History
```

**Takeaway:** Owner → Counter → dish chuno → kitchen mein bhejo → ready par owner ko ghanti → Bills: Print bill, Settle bill →
receipt. Cold drink jaisi cheez, jise banana nahi, ka paisa seedha le sakte ho.

**Catering:** Owner → Counter → Catering bookings → naam, date, advance → beech mein part payment → delivery par baaki paisa
→ bill.

**Bill mein galti:** Owner → History → bill → Correct bill ya Cancel bill, wajah ke saath. Purana bill history mein dikhta
rehta hai.

**Settings mein:** menu aur rate, ek saath sab rate badalna, sold out, staff aur PIN, tables, tax, UPI, Table QR, backup.

**App kis par chalta hai**

| Cheez | Kahan |
|---|---|
| App (website, phone par install hoti hai) | GitHub Pages |
| Data, login, server ke rules | Supabase |
| Bill print | Android phone + RawBT app + 80 mm printer |

**Abhi nahi hai:** Swiggy/Zomato se automatic order, roz ka automatic backup, bina internet order lena, kitchen slip print,
CGST/SGST alag dikhana, din ka cash hisaab aur kharcha.

## 2. Dusre restaurant ke liye: aapko bas yeh karna hai

1. Naya khali GitHub repo banao, aur Claude Code mein is repo ke saath woh bhi jodo.
2. Naya khali Supabase project banao (region: Mumbai) aur connector mein jodo.
3. Yeh likho, bas naam badal kar:

> **BLUEPRINT.md padho aur "RESTAURANT KA NAAM, AREA" ke liye app banao.**

Ho sake to saath mein do: menu card ki photo, logo, pata, aur kitni tables hain. Jo nahi doge, Claude dhoondhega ya
poochega. **Prices hamesha restaurant se check karwana.**

---

## Steps for Claude

The user is not technical. Do the technical work yourself, answer in short simple Hinglish, and ask at most one round
of questions, only for what you could not find.

### 1. Keep it separate

One restaurant is one repository and one Supabase project. Never write to another restaurant's repository or database.
Check which project the connector points at before every database change.

### 2. Learn about the restaurant

From the name and area, look up the address, cuisine, opening hours, signature dishes, price level and what its signboard
and interior look like. Then settle these with the user:

| Need | If it is missing |
|---|---|
| Menu with prices, veg or non-veg | Ask for a photo of the menu card. Never invent dishes or prices |
| Logo | Draw a simple wordmark. Do not copy one from the web without permission |
| Address, phone, GSTIN | Use what you found and mark it "please check" |
| Number of tables | 12 |
| Food photos | Leave out. Only use photos the restaurant owns |
| Extra features | Propose three from the list below |

### 3. Show the plan and wait

One short message: the look in two sentences, the features, the menu source, what will be created in Supabase. Start after
the user says yes.

### 4. Copy and rename

Copy everything except `.git`, `node_modules`, `dist`, `.env.local`, `supabase/.temp` and `supabase/migrations/`.

| File | Change |
|---|---|
| `src/brand.ts` | Every field. `id` must be new: apps on the same web address share phone storage |
| `src/lib/menu.ts` | The dishes, one per line under `# Section`, with one price or half and full. `CATEGORIES` comes from the sections. Empty the catering list if there is none |
| `src/lib/sample.ts` | Demo orders name dishes. Check the names against the new menu |
| `src/lib/engine.ts` | `emptyState`: tables and tax. `PLANS`: subscription prices |
| `src/styles.css`, `src/pages/Home.tsx` | The new look, step 5 |
| `public/` | Logo, `icon-192`, `icon-512`, `icon-maskable`, `icon-apple`, `food/hero.webp` |
| `public/sw.js` | The `CACHE` name |
| `public/pulse.js` | `KEY`: the new app's own key from the Developer Panel, or its errors land under Madina Hotel. Without one, remove the file, its tag in `index.html` and its entry in `sw.js` |
| `.github/workflows/deploy.yml` | Branch, project URL, publishable key |
| `supabase/config.jsonc`, `package.json`, `README.md` | Name |

Then search the code for `madina`, `vasai` and the old project reference. Nothing may be left.

### 5. Give it its own look

It must not look like Madina Hotel with other colours. Take the idea from the restaurant itself, then change all of these:

- **Colours:** the variables at the top of `styles.css`, and `themeColor` in `brand.ts`. Text contrast at least 4.5 to 1.
- **Lettering:** another display font, with one that covers the local script.
- **Home page:** another layout and one moving detail that belongs to this place. Madina has a pot whose lid lifts.
- **Table shape:** Madina uses arches. Use a shape from this restaurant.
- **Corners, borders, spacing:** one consistent choice.

| Kind of place | A direction to start from |
|---|---|
| Mughlai, biryani | Copper, deep maroon, lattice pattern, rising steam |
| South Indian | Banana leaf green, white, brass, kolam lines that draw themselves |
| Punjabi dhaba | Truck art colours, painted signboard lettering, highway stripes |
| Coastal, seafood | Sea blue, sand, fishing net lines, a slow wave |
| Cafe, bakery | Cream, coffee brown, handwritten chalkboard, a filling cup |
| Chinese, Asian | Black, red lacquer, paper lantern that sways |
| Pizza, fast food | Bright red and yellow, bold rounded type, checked paper |

Keep: buttons at least 44px high, no sideways scrolling at 320px, motion off when the phone asks for less motion, and fast
short animations. Slow phones are normal here.

### 6. Features

Already working, keep all of it:

- Owner, waiter and kitchen screens. The owner can open every section.
- One bill per table: later orders join it until it is settled. Discount, tax, UPI QR. The bill can be printed before the guest pays, and the receipt after, with how they paid.
- Kitchen columns, "Extra for this table" tag.
- Loud ring and pop-up until someone answers: in the kitchen for every new order, on the waiter's phone when an order is ready. On a locked phone a notification, repeated up to five times.
- Veg and non-veg marks and filters, dish search, sold out switch.
- Bill history by day with search. Sales reports by day, dish and waiter.
- Swiggy and Zomato orders typed in by a waiter: kitchen, rider handover, own totals. Not an automatic link to their apps. Off by default: `onlineOrders` in `src/brand.ts`.
- Counter orders: the owner sends a takeaway order to the kitchen first. It has its own open bill in Bills, can be settled once the kitchen marks it ready, and rings on the owner's page then. What needs no cooking can be paid at once and stays out of the kitchen.
- Corrections: a closed bill can be cancelled with a reason, or corrected. A correction cancels the old bill and makes a new one on the same day. Cancelled bills stay in History and count nowhere.
- Catering bookings: customer, delivery date, advance, part payments and balance. Money counts on the day it comes in. The bill is made on delivery. The kitchen sees today's and tomorrow's, without money or phone numbers.
- Receipts: on Android they go straight to an 80 mm ESC/POS printer through the RawBT app (`src/lib/receipt.ts`); elsewhere the print window opens.
- English, Hinglish and Hindi, picked on each phone. New text on a screen needs a line in `src/lib/words.ts`, and new dish words go in `DISH_WORDS`; `npm test` lists what is missing for dishes and engine messages.
- Half and full plates, and a separate catering card that only waiters can order from.
- Menu editing, price change for all items with undo, staff with PINs, daily order limit and subscription plans.
- Table QR ordering, off until the owner turns it on. Backup, demo data, install on the phone, opens without internet.

Extra features to offer. Pick three that suit the place:

| Feature | Good for | Needs |
|---|---|---|
| Other sizes, add-ons | Mughlai, pizza, cafe | Dish options in menu, order lines and price check |
| Split a table's bill, part cash and part UPI | Family places, bars | Several payments per bill, as catering bills already have |
| Move or join tables | Large groups | New rule in `engine.ts` |
| Regular customers with phone number and points | Cafes | Customer table, consent, privacy note |
| Stock count that marks a dish sold out | Seafood, daily specials | Count on dish, reduced when ordering |
| Happy hour or lunch prices by time | Cafes, bars | Price rule checked on the server |
| Marathi or another language | Everyone | One more column in `words.ts` and `DISH_WORDS` |
| Table booking | Fine dining | Booking table and owner screen |
| Daily automatic backup | Everyone | Scheduled job and a place to keep the file |
| Kitchen slip on a printer | Large kitchens | Second slip in `src/lib/slip.ts` |
| CGST and SGST on the bill | GST registered places | Split in `engine.ts` totals and on the slip |
| Day closing with cash count | Everyone | Closing table and report |
| Expense entry and daily profit | Small owners | Expense table and report |
| Daily summary to the owner | Busy owners | Scheduled job, message service |

Rules for a new feature: put the rule in `engine.ts`, write a test, save it in the database, and let the server check it.
A check that is only on the phone does not count.

### 7. Database

Before anything reaches the project, tell the user in plain words what will be created and wait for an OK.

1. Apply these from Madina Hotel's `supabase/migrations/`, in this order, then any changes for new features:
   1. `*_hotel.sql`
   2. `*_push.sql`
   3. `*_half_full_menu.sql`, only the part above `delete from private.dishes`. The rest is Madina's own menu.
   4. `*_online_orders.sql`
   5. `*_corrections_catering.sql`
   6. `*_kitchen_bell.sql`

   Skip `connection_test`, `hotel_menu`, `remove_dish_photos` and `cold_drinks`.
2. Apply the menu: `npm run -s seed` prints the SQL from `brand.ts` and `menu.ts`.
3. Save them as migration files, named with the versions the project gives them.
4. Deploy the `hotel` function with `verify_jwt` off. It checks people itself. It imports from `src/`, so deploy it again
   after any change to `engine.ts`, or the phone and the server will follow different rules.
5. In `src/lib/store.ts` set `forceFunctionRegion` to the project's region. A function far from its database is slow.
6. Run the security advisor. Expected notes: tables in `private` without policies, and the `hotel_*` functions that the app
   is meant to call.

Never ask for a secret key or password in chat, and never put one in the code. The app only needs the project URL and the
publishable key.

### 8. Test before going live

- `npm test` and `npm run build`.
- Three separate browser windows as owner, waiter and kitchen: log in, order, cook, ring, serve, **order again on the same
  table, settle one bill**, find it in history, print.
- A counter order through the kitchen and settled after, a cold drink paid at once that stays out of the kitchen, a corrected and a cancelled bill, and a catering booking with an advance, a part
  payment, delivery, and one cancelled with money given back. The day's total must match each time.
- Every screen in English, Hinglish and Hindi.
- Wrong price, wrong PIN five times, 20 orders at once, a guest trying owner actions. All must be refused or handled.
- Widths 320, 390 and 1280. No sideways scrolling.
- The same waiter to kitchen order on the real project with temporary staff. Remove them afterwards.

### 9. Go live

1. The user turns on Pages: repository Settings, Pages, Source: GitHub Actions. Then push.
2. The user creates the owner under Authentication, Users, with Auto Confirm on. Then:
   `insert into private.owners select id from auth.users where email = '...';`
   Without this nobody can log in, so do it before handing over.
3. The owner adds waiters and kitchen staff in Settings.
4. Open the live address and check every screen.
5. On the Android phone at the counter: install RawBT, add the 80 mm printer there, and print one real receipt.

### 10. Tell the user

The address, what was tested and what was not, which prices still need checking, and that Supabase's free plan keeps no
backups, can pause an unused project and limits how many projects are active. For a paying restaurant suggest the paid plan.

## Mistakes already made once

- Slow taps: every step waited for the server. Quick changes now show at once and are sent behind. Orders and payments wait.
- The phone and the database disagreed on the day. Days are always counted in Indian time.
- `Map.groupBy` and other new browser features are missing on older phones.
- Sound needs one tap after the app opens. That is a browser rule, so show a button for it.
- Two people changing the same order: the server saves only if nothing changed since it looked, else it checks again.
