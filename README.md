# Madina Hotel

Table ordering for Madina Hotel, Vasai-Virar: 12 tables, 42 dishes, four screens in one app.

| Screen | Address | What it does |
|---|---|---|
| Customer | `#/table/7` | Menu, cart, order tracking, call waiter, request bill |
| Waiter | `#/waiter` | Table status, add items, mark served, cancel new orders |
| Kitchen | `#/kitchen` | New, Preparing and Ready columns, sound alert |
| Owner | `#/owner` | Sales, bills and payment type, history, prices, sold-out, table QR |

## Status: demo

Data is saved in one browser and syncs between its tabs only. There is no staff login. Do not take real orders
until a shared database and logins are added.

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
