# Madina Hotel

Table ordering for Madina Hotel, Vasai West: 12 tables, 215 items on the menu card, all screens in one app.

| Screen | Address | Who | What it does |
|---|---|---|---|
| Waiter | `#/waiter` | Name and PIN | Table status, take orders, mark served, cancel new orders |
| Kitchen | `#/kitchen` | Name and PIN | New, Preparing and Ready columns, ring for every new order |
| Owner | `#/owner` | Email and password | Sales, counter sales, catering bookings, bills, history and all settings. Can also open Waiter and Kitchen |
| Menu | `#/menu` | Anyone | Read-only menu |
| Table | `#/table/7` | Anyone | Phone ordering, only while Table QR is on in Settings |

Owner settings: menu items, one-by-one and bulk price changes, staff, subscription, tables, tax, UPI, table QR, password,
backup and demo data.

The app can be installed from the home page. `public/sw.js` keeps a copy so it opens without internet.

## Plans

| Plan | Orders a day | Price |
|---|---|---|
| Starter | 1,000 | Included |
| Growth | 2,000 | ₹3,000 |
| Unlimited | No limit | ₹5,000 |

Days are counted in Indian time. The owner can only request a plan. After payment, turn it on in the Supabase SQL editor:
`select private.set_plan('growth');`

## How it works

- Data is in Supabase, in the `private` schema, which the web API cannot reach.
- Screens read through `hotel_view`, `hotel_report` and `hotel_bills`. Each checks who is asking.
- Every change goes to the `hotel` Edge Function, which runs the rules in `src/lib/engine.ts` and saves in one step.
- After each change a live message tells every open screen to refresh.
- Five wrong PINs lock that name for 5 minutes. Changing a PIN logs that person out.

To make someone the owner, create the user under Authentication in Supabase, then run in the SQL editor:
`insert into private.owners select id from auth.users where email = '...';`

## Run

```bash
npm install
cp .env.example .env.local   # then fill in the project URL and publishable key
npm run dev
```

`npm test` checks the ordering and billing rules. `npm run build` writes a static site to `dist/`.

## Another restaurant

`BLUEPRINT.md` explains how to build a separate app for another restaurant from this one.

## Code

- `src/brand.ts`: the restaurant's name, address and colour
- `public/pulse.js`: tells the developer when the app breaks. Set its `VERSION` with the one in `package.json`
- `src/lib/engine.ts`: every rule for orders and bills, as one pure function
- `src/lib/store.ts`: reading, writing, login and live updates
- `supabase/migrations/`: tables and database functions
- `supabase/functions/hotel/`: the server function. Deploy it again after changing `engine.ts`
- `src/lib/menu.ts`: starting menu, with half and full prices and the catering card. The live menu is in the database
- `src/pages/`: the four screens
