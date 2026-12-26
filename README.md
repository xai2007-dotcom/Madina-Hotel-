# Madina Hotel

Table ordering for Madina Hotel, Vasai-Virar: 12 tables, 42 dishes, four screens in one app.

| Screen | Address | Who | What it does |
|---|---|---|---|
| Waiter | `#/waiter` | Waiter PIN | Table status, take orders, mark served, cancel new orders |
| Kitchen | `#/kitchen` | Kitchen PIN | New, Preparing and Ready columns, sound alert |
| Owner | `#/owner` | Owner PIN | Sales, bills, history and all settings. Can also open Waiter and Kitchen |
| Menu | `#/menu` | Anyone | Read-only menu |
| Table | `#/table/7` | Anyone | Phone ordering, only while Table QR is on in Settings |

Owner settings: menu items, one-by-one and bulk price changes, staff, subscription, tables, tax, UPI, table QR, PIN,
backup and demo data.

The app can be installed from the home page. `public/sw.js` keeps a copy so it opens without internet.

## Plans

| Plan | Orders a day | Price |
|---|---|---|
| Starter | 1,000 | Included |
| Growth | 2,000 | ₹3,000 |
| Unlimited | No limit | ₹5,000 |

Days are counted in Indian time. The owner can only request a plan. Turning it on is the `planActivate` action of the
`admin` role, which needs a provider screen or payment webhook on the server. Until then Settings shows test buttons.

## Status: not ready for real orders

Data is saved in one browser and syncs between its tabs only. PINs are a screen lock, not security. Both need a shared
database with server login. Setting `shared: true` on the new store hides the setup notices and plan test buttons.

## Run

```bash
npm install
npm run dev
```

`npm test` checks the ordering and billing rules. `npm run build` writes a static site to `dist/`.

## Code

- `src/lib/engine.ts`: every rule for orders and bills, as one pure function
- `src/lib/store.ts`: where data is saved. Replace `store` here to move to Supabase
- `src/lib/menu.ts`: starting menu. A dish's position is its id, so only add at the end
- `src/pages/`: the four screens

When moving to Supabase, repeat the checks in `engine.ts` on the server. The role sent by a screen proves nothing
without login.
