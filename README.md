# AA Auto Spares – Billing & Inventory

Offline Windows desktop app for AA Auto Spares (Tamil Nadu, GST composition scheme):
billing, purchases, stock, payments and reports on one laptop, with no monthly fee.

The full plan (SRS) is in [docs/SRS.md](docs/SRS.md).

## Version 0.2.0 – daily billing

| Area | Status |
| --- | --- |
| Owner login, recovery key, auto-lock | Working |
| Settings (shop details, GST scheme, bill text) | Working |
| Products, categories, brands, units | Working |
| Backup (daily on close, Backup now, second folder, before updates) | Working |
| Database: all 29 tables and migrations | Done |
| Core rules: paise, rounding, amount in words, bill totals, numbering, average cost, stock check | Done, with tests |
| Customers and vendors with balances and ledgers | Working |
| Purchase entry (GST or non-GST bill, transport, serial numbers, payment) | Working |
| Stock list, stock history, stock adjustment | Working |
| Billing: Bill of Supply, drafts, discounts, serial numbers, credit, cancel | Working |
| Bill print and PDF (A4, composition declaration, amount in words) | Working |
| Payments in and out, oldest dues settled first | Working |
| Home: today's sales, cash received, month profit, dues, stock value | Working |
| Reports, quotations, returns, expenses, WhatsApp, Excel | Next (Phase 2) |

## Get the Windows installer

Every push to GitHub runs the tests and builds the installer automatically.

1. Open the repository on GitHub and click the **Actions** tab.
2. Click the latest green run named **Test and build Windows installer**.
3. Under **Artifacts**, download **AA-Auto-Spares-Billing-Setup** (a zip).
4. Unzip it and run `AA-Auto-Spares-Billing-Setup-x.y.z.exe`.
5. Windows may show **"Windows protected your PC"** because the installer is not code-signed.
   Click **More info → Run anyway**.

The shop's data lives in `%APPDATA%\aa-auto-spares-billing\data\aa-auto-spares.db`
and backups in `%APPDATA%\aa-auto-spares-billing\Backups`. Uninstalling or upgrading
the app never deletes them.

## For developers

Requirements: Node.js 22+, and on Windows the "Desktop development with C++" build tools
(only needed to run the app in development).

```bash
npm install
npm test            # unit tests (money, GST, numbering, stock, database)
npm run typecheck
npm run dev         # run the app with hot reload
npm run dist:win    # build the Windows installer into dist/
```

`npm run dev` rebuilds the SQLite driver for Electron; `npm test` rebuilds it back for
Node. That is expected.

### Project layout

```
src/
  main/            Electron main process (the "core")
    core/          pure business rules: financial year, numbering, costing
    db/            schema.ts (all tables), client.ts, migrations/
    services/      auth, settings, products, numbering, backup
    ipc.ts         the fixed list of calls the screens may make
    index.ts       app start, window, daily backup
  preload/         sandboxed bridge exposing window.api
  shared/          code used by both sides: money, words, bill calculation, API types
  renderer/        React screens (Tailwind CSS, shadcn/ui-style components)
tests/             Vitest tests
```

### Rules the code follows

- Money is stored as whole paise (`_paise`), quantities as thousandths (`_milli`),
  percentages as basis points (`_bp`). No floating-point maths on stored values.
- Composition scheme: every sale is a Bill of Supply with
  "COMPOSITION TAXABLE PERSON, NOT ELIGIBLE TO COLLECT TAX ON SUPPLIES"; GST on purchases
  is part of cost.
- Final documents are never edited or deleted; they are cancelled or reversed.
- Stock changes only through documents, and every change writes a `stock_movement` row.
- Schema changes go through `npm run db:generate` (Drizzle migrations); never edit
  an old migration.
