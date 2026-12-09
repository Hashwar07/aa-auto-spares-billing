# Plan (SRS) – summary

The full, editable plan lives in Claude Docs:
https://claude.ai/artifact/X8ADKGmrqTxoxHGX3VpwYC

## Key decisions

- **Shop:** AA Auto Spares, Tamil Nadu. One owner, one Windows laptop, works offline.
- **GST:** registered under the **composition scheme**.
  - Every sale is a **Bill of Supply**; no GST is shown or charged to customers.
  - The bill top prints **COMPOSITION TAXABLE PERSON, NOT ELIGIBLE TO COLLECT TAX ON SUPPLIES**.
  - Sales within Tamil Nadu only.
  - GST paid on purchases cannot be claimed back, so it is part of the cost.
  - Settings has a switch for the regular scheme (Tax Invoice with CGST/SGST), built in but off.
- **Money:** stored in paise, shown as ₹ with 2 decimals; bill total rounds to the nearest rupee.
- **Numbers:** BOS/2026-27/0001, QT/…, SR/…, PUR/…, PR/…, RCT/…, restarting each 1 April
  (after 9,999 in a year: BOS/26-27/10000, still within 16 characters).
- **Cost:** weighted average cost; each sale line stores its cost for profit.
- **History:** final bills are never edited or deleted; cancel or return instead.
- **Stock:** cannot go below zero; every change is recorded.
- **Backups:** daily on close, a second folder (pen drive / Google Drive), and before every update.

## Phases

1. **Phase 1 (daily use):** login, settings, masters, purchases, stock, billing, bill PDF/print,
   payments, backup.
2. **Phase 2:** dashboard, reports, quotations, returns, expenses, WhatsApp sharing, Excel import/export.
3. **Phase 3:** warranty and service history, thermal printer, analytics.
