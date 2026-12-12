import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { History, Search, SlidersHorizontal } from 'lucide-react'
import type { ProductDto, StockMovementDto } from '@shared/api'
import { lineAmount } from '@shared/money'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select } from '@renderer/components/ui'
import { cn, unwrap } from '@renderer/lib/utils'
import { dmy, formatPaise, formatQty, tryMilli, tryPaise } from '@renderer/lib/format'

const DOC_LABEL: Record<string, string> = {
  opening: 'Opening stock',
  purchase: 'Purchase',
  purchase_cancel: 'Purchase cancelled',
  sale: 'Bill',
  sale_cancel: 'Bill cancelled',
  sales_return: 'Customer return',
  purchase_return: 'Return to vendor',
  adjustment: 'Adjustment'
}

export function StockPage() {
  const [items, setItems] = useState<ProductDto[]>([])
  const [search, setSearch] = useState('')
  const [onlyLow, setOnlyLow] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [history, setHistory] = useState<ProductDto | null>(null)
  const [adjust, setAdjust] = useState<ProductDto | null>(null)

  const load = useCallback(() => {
    unwrap(window.api.products.list({ search })).then(setItems, (e) => setError(e.message))
  }, [search])
  useEffect(() => {
    const t = setTimeout(load, 120)
    return () => clearTimeout(t)
  }, [load])

  const isLow = (p: ProductDto) => p.lowStockMilli > 0 && p.stockMilli <= p.lowStockMilli
  const shown = onlyLow ? items.filter(isLow) : items
  const value = items.reduce((a, p) => a + lineAmount(p.avgCostPaise, Math.max(p.stockMilli, 0)), 0)

  return (
    <>
      <PageHeader title="Stock" description={`Stock value at cost: ₹${formatPaise(value)}`} />
      {error && <Alert>{error}</Alert>}
      <Card>
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
          <div className="relative flex-1">
            <Search className="absolute top-2.5 left-3 size-4 text-slate-400" />
            <Input className="pl-9" placeholder="Search products" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} /> Only low stock
          </label>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">Product</th>
              <th className="px-4 py-2 text-right font-medium">In stock</th>
              <th className="px-4 py-2 text-right font-medium">Avg cost (₹)</th>
              <th className="px-4 py-2 text-right font-medium">Value (₹)</th>
              <th className="px-4 py-2 text-right font-medium">Selling (₹)</th>
              <th className="w-56 px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                  Nothing to show.
                </td>
              </tr>
            )}
            {shown.map((p) => (
              <tr key={p.id} className="border-t border-slate-100">
                <td className="px-4 py-2">
                  <div className="font-medium">{p.name}</div>
                  <div className="text-xs text-slate-500">{[p.partNo, p.brandName].filter(Boolean).join(' · ')}</div>
                </td>
                <td className={cn('tabular px-4 py-2 text-right', isLow(p) && 'font-medium text-amber-700')}>
                  {formatQty(p.stockMilli)} {p.unitName} {isLow(p) && <Badge tone="warn">low</Badge>}
                </td>
                <td className="tabular px-4 py-2 text-right">{formatPaise(p.avgCostPaise)}</td>
                <td className="tabular px-4 py-2 text-right">{formatPaise(lineAmount(p.avgCostPaise, Math.max(p.stockMilli, 0)))}</td>
                <td className="tabular px-4 py-2 text-right">{formatPaise(p.sellingPricePaise)}</td>
                <td className="px-4 py-1.5 text-right whitespace-nowrap">
                  <Button variant="ghost" size="sm" onClick={() => setHistory(p)}>
                    <History /> History
                  </Button>
                  {!p.trackSerial && (
                    <Button variant="ghost" size="sm" onClick={() => setAdjust(p)}>
                      <SlidersHorizontal /> Adjust
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <HistoryModal product={history} onClose={() => setHistory(null)} />
      <AdjustModal
        product={adjust}
        onClose={() => setAdjust(null)}
        onDone={() => {
          setAdjust(null)
          load()
        }}
      />
    </>
  )
}

function HistoryModal({ product, onClose }: { product: ProductDto | null; onClose: () => void }) {
  const [rows, setRows] = useState<StockMovementDto[]>([])
  useEffect(() => {
    if (product) unwrap(window.api.stock.movements(product.id)).then(setRows, () => setRows([]))
  }, [product])
  const link = (m: StockMovementDto) =>
    m.docType.startsWith('sale') ? `/sales/${m.docId}` : m.docType.startsWith('purchase') && m.docId ? `/purchases/${m.docId}` : null
  return (
    <Modal open={!!product} wide title={`Stock history · ${product?.name ?? ''}`} onClose={onClose}>
      <div className="max-h-[60vh] overflow-y-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">Date</th>
              <th className="px-3 py-2 font-medium">What</th>
              <th className="px-3 py-2 text-right font-medium">In / out</th>
              <th className="px-3 py-2 text-right font-medium">Balance</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                  No stock movements yet.
                </td>
              </tr>
            )}
            {rows.map((m) => {
              const l = link(m)
              return (
                <tr key={m.id} className="border-t border-slate-100">
                  <td className="px-3 py-2">{dmy(m.date)}</td>
                  <td className="px-3 py-2">
                    {DOC_LABEL[m.docType] ?? m.docType}{' '}
                    {m.docNumber &&
                      (l ? (
                        <Link to={l} className="text-brand-700 hover:underline" onClick={onClose}>
                          {m.docNumber}
                        </Link>
                      ) : (
                        m.docNumber
                      ))}
                    {m.note && <div className="text-xs text-slate-500">{m.note}</div>}
                  </td>
                  <td className={cn('tabular px-3 py-2 text-right font-medium', m.qtyChangeMilli > 0 ? 'text-emerald-700' : 'text-red-700')}>
                    {m.qtyChangeMilli > 0 ? '+' : ''}
                    {formatQty(m.qtyChangeMilli)}
                  </td>
                  <td className="tabular px-3 py-2 text-right">{formatQty(m.balanceAfterMilli)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Modal>
  )
}

function AdjustModal({ product, onClose, onDone }: { product: ProductDto | null; onClose: () => void; onDone: () => void }) {
  const [direction, setDirection] = useState<'out' | 'in'>('out')
  const [qty, setQty] = useState('')
  const [cost, setCost] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setDirection('out')
    setQty('')
    setCost('')
    setReason('')
    setError(null)
  }, [product])

  async function save() {
    if (!product) return
    const q = tryMilli(qty)
    if (!q || q <= 0) return setError('Enter the quantity')
    const c = cost.trim() ? tryPaise(cost) : null
    if (cost.trim() && c === null) return setError('Cost is not valid')
    setBusy(true)
    setError(null)
    try {
      await unwrap(
        window.api.stock.adjust({ productId: product.id, qtyChangeMilli: direction === 'in' ? q : -q, unitCostPaise: c, reason })
      )
      onDone()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={!!product}
      title={`Adjust stock · ${product?.name ?? ''}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy}>
            Save adjustment
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-slate-600">
        For damaged, lost or found items, or to match a physical count. Purchases and bills change stock on their own.
        Now in stock: {product && `${formatQty(product.stockMilli)} ${product.unitName}`}.
      </p>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Type">
          <Select value={direction} onChange={(e) => setDirection(e.target.value as 'in' | 'out')}>
            <option value="out">Remove from stock</option>
            <option value="in">Add to stock</option>
          </Select>
        </Field>
        <Field label="Quantity">
          <Input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
        </Field>
        {direction === 'in' && (
          <Field label="Cost per unit (₹)" hint={`Leave empty to use average cost ₹${formatPaise(product?.avgCostPaise ?? 0)}`} className="col-span-2">
            <Input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
          </Field>
        )}
        <Field label="Reason *" className="col-span-2">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. damaged in rain" />
        </Field>
        {error && (
          <div className="col-span-2">
            <Alert>{error}</Alert>
          </div>
        )}
      </div>
    </Modal>
  )
}
