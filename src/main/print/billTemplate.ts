/**
 * A4 Bill of Supply for a composition dealer, as one self-contained HTML page.
 * Used for both printing and saving as PDF.
 */
import { formatPaise, formatQty } from '@shared/money'
import { amountInWords } from '@shared/words'
import type { SaleDetail } from '@shared/api'

export const COMPOSITION_DECLARATION = 'COMPOSITION TAXABLE PERSON, NOT ELIGIBLE TO COLLECT TAX ON SUPPLIES'

function esc(s: string | null | undefined): string {
  return (s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

function dmy(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}-${m}-${y}`
}

export function billHtml(s: SaleDetail): string {
  const shop = s.shop
  const isComposition = shop.gstScheme === 'composition'
  const anyHsn = s.lines.some((l) => l.hsn)
  const anyDiscount = s.lines.some((l) => l.lineDiscountPaise > 0)
  const balance = s.totalPaise - s.paidPaise
  const addr = [shop.addressLine1, shop.addressLine2, [shop.city, shop.pincode].filter(Boolean).join(' - ')]
    .filter(Boolean)
    .map(esc)
    .join(', ')
  const title = isComposition ? 'BILL OF SUPPLY' : 'TAX INVOICE'

  const rows = s.lines
    .map(
      (l, i) => `
      <tr>
        <td class="c">${i + 1}</td>
        <td>
          <div class="item">${esc(l.name)}</div>
          ${l.partNo ? `<div class="sub">Part no. ${esc(l.partNo)}</div>` : ''}
          ${l.serials.length ? `<div class="sub">Serial: ${l.serials.map((x) => esc(x.serialNo)).join(', ')}</div>` : ''}
        </td>
        ${anyHsn ? `<td class="c">${esc(l.hsn)}</td>` : ''}
        <td class="r">${formatQty(l.qtyMilli)} ${esc(l.unit)}</td>
        <td class="r">${formatPaise(l.ratePaise)}</td>
        ${anyDiscount ? `<td class="r">${l.lineDiscountPaise ? formatPaise(l.lineDiscountPaise) : ''}</td>` : ''}
        <td class="r">${formatPaise(l.grossPaise - l.lineDiscountPaise)}</td>
      </tr>`
    )
    .join('')

  const totals: [string, string, string?][] = [['Sub total', formatPaise(s.subtotalPaise - s.lineDiscountPaise)]]
  if (s.billDiscountPaise) totals.push(['Discount', '- ' + formatPaise(s.billDiscountPaise)])
  if (s.roundOffPaise) totals.push(['Round off', (s.roundOffPaise > 0 ? '+ ' : '- ') + formatPaise(Math.abs(s.roundOffPaise))])
  totals.push(['Total', '₹ ' + formatPaise(s.totalPaise), 'grand'])
  if (s.status === 'final') {
    totals.push(['Received', formatPaise(s.paidPaise)])
    if (balance > 0) totals.push(['Balance due', '₹ ' + formatPaise(balance), 'due'])
  }

  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${esc(s.number ?? 'Draft bill')}</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 11pt; color: #111; margin: 0; }
  .sheet { border: 1px solid #333; padding: 0; position: relative; }
  .decl { text-align: center; font-weight: 700; font-size: 10pt; letter-spacing: .3px; padding: 6px 8px; border-bottom: 1px solid #333; }
  .head { display: flex; justify-content: space-between; padding: 10px 12px; border-bottom: 1px solid #333; }
  .shop { font-size: 18pt; font-weight: 700; margin-bottom: 2px; }
  .muted { color: #444; font-size: 9.5pt; line-height: 1.45; }
  .title { text-align: right; }
  .title .t { font-size: 14pt; font-weight: 700; letter-spacing: 1px; }
  .meta { display: flex; border-bottom: 1px solid #333; }
  .meta > div { flex: 1; padding: 8px 12px; }
  .meta > div + div { border-left: 1px solid #333; }
  .label { font-size: 8.5pt; color: #555; text-transform: uppercase; letter-spacing: .5px; }
  .val { font-weight: 600; }
  table.items { width: 100%; border-collapse: collapse; }
  table.items th { font-size: 9pt; text-align: left; background: #f1f1f1; border-bottom: 1px solid #333; padding: 6px 8px; }
  table.items td { padding: 6px 8px; border-bottom: 1px solid #ddd; vertical-align: top; }
  .c { text-align: center; } .r { text-align: right; white-space: nowrap; }
  th.r { text-align: right; } th.c { text-align: center; }
  .item { font-weight: 600; } .sub { font-size: 9pt; color: #555; }
  .bottom { display: flex; border-top: 1px solid #333; }
  .words { flex: 1; padding: 10px 12px; }
  .totals { width: 42%; border-left: 1px solid #333; }
  .totals div { display: flex; justify-content: space-between; padding: 4px 12px; }
  .totals .grand { font-size: 13pt; font-weight: 700; border-top: 1px solid #333; border-bottom: 1px solid #333; padding: 6px 12px; }
  .totals .due { font-weight: 700; }
  .foot { display: flex; justify-content: space-between; align-items: flex-end; border-top: 1px solid #333; padding: 10px 12px; min-height: 80px; }
  .terms { font-size: 9pt; color: #444; max-width: 60%; }
  .sign { text-align: center; font-size: 9.5pt; }
  .sign .line { margin-top: 36px; border-top: 1px solid #555; padding-top: 3px; }
  .thanks { text-align: center; font-size: 9.5pt; padding: 6px; border-top: 1px solid #333; }
  .stamp { position: absolute; top: 40%; left: 50%; transform: translate(-50%, -50%) rotate(-18deg); font-size: 64pt; font-weight: 800;
           color: rgba(200, 0, 0, .18); border: 6px solid rgba(200, 0, 0, .18); padding: 4px 24px; }
</style></head>
<body><div class="sheet">
  ${s.status === 'cancelled' ? '<div class="stamp">CANCELLED</div>' : s.status === 'draft' ? '<div class="stamp">DRAFT</div>' : ''}
  ${isComposition ? `<div class="decl">${COMPOSITION_DECLARATION}</div>` : ''}
  <div class="head">
    <div>
      <div class="shop">${esc(shop.shopName)}</div>
      <div class="muted">${addr}${shop.phone ? `<br>Phone: ${esc(shop.phone)}` : ''}${shop.email ? ` · ${esc(shop.email)}` : ''}
      ${shop.gstin ? `<br>GSTIN: <b>${esc(shop.gstin)}</b>` : ''} · State: ${esc(shop.stateName)} (${esc(shop.stateCode)})</div>
    </div>
    <div class="title"><div class="t">${title}</div><div class="muted">Original for recipient</div></div>
  </div>
  <div class="meta">
    <div>
      <div class="label">Bill to</div>
      <div class="val">${esc(s.customer.name)}</div>
      <div class="muted">${esc(s.customer.address)}${s.customer.phone ? `<br>Phone: ${esc(s.customer.phone)}` : ''}${
        s.customer.gstin ? `<br>GSTIN: ${esc(s.customer.gstin)}` : ''
      }</div>
    </div>
    <div>
      <div class="label">Bill no.</div><div class="val">${esc(s.number ?? 'DRAFT')}</div>
      <div class="label" style="margin-top:6px">Date</div><div class="val">${dmy(s.billDate)}</div>
    </div>
  </div>
  <table class="items">
    <thead><tr>
      <th class="c" style="width:32px">#</th><th>Item</th>${anyHsn ? '<th class="c">HSN</th>' : ''}
      <th class="r">Qty</th><th class="r">Rate (₹)</th>${anyDiscount ? '<th class="r">Disc. (₹)</th>' : ''}<th class="r">Amount (₹)</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="bottom">
    <div class="words">
      <div class="label">Amount in words</div>
      <div class="val">${esc(amountInWords(s.totalPaise))}</div>
      ${s.notes ? `<div class="muted" style="margin-top:8px">Note: ${esc(s.notes)}</div>` : ''}
      ${s.status === 'cancelled' && s.cancelReason ? `<div class="muted" style="margin-top:8px">Cancelled: ${esc(s.cancelReason)}</div>` : ''}
    </div>
    <div class="totals">
      ${totals.map(([k, v, cls]) => `<div class="${cls ?? ''}"><span>${k}</span><span>${v}</span></div>`).join('')}
    </div>
  </div>
  <div class="foot">
    <div class="terms">${shop.billTerms ? `<b>Terms:</b> ${esc(shop.billTerms)}` : ''}</div>
    <div class="sign">For <b>${esc(shop.shopName)}</b><div class="line">Authorised signatory</div></div>
  </div>
  ${shop.billFooter ? `<div class="thanks">${esc(shop.billFooter)}</div>` : ''}
</div></body></html>`
}

/** Safe file name for a bill PDF, e.g. BOS-2026-27-0001.pdf */
export function billFileName(s: SaleDetail): string {
  return `${(s.number ?? `DRAFT-${s.id}`).replace(/[^A-Za-z0-9-]/g, '-')}.pdf`
}
