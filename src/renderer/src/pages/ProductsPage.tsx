import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Plus, Search } from 'lucide-react'
import type { NamedItem, ProductDto, UnitItem } from '@shared/api'
import { formatPaise, formatQty, qtyToMilli, rupeesToPaise } from '@shared/money'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Textarea } from '@renderer/components/ui'
import { unwrap } from '@renderer/lib/utils'

interface FormState {
  name: string
  partNo: string
  modelNo: string
  categoryId: string
  brandId: string
  unitId: string
  hsn: string
  purchasePrice: string
  sellingPrice: string
  lowStock: string
  trackSerial: boolean
  warrantyMonths: string
  specs: string
  openingStock: string
  openingCost: string
}

function emptyForm(units: UnitItem[]): FormState {
  return {
    name: '',
    partNo: '',
    modelNo: '',
    categoryId: '',
    brandId: '',
    unitId: String(units.find((u) => u.name === 'Nos')?.id ?? units[0]?.id ?? ''),
    hsn: '',
    purchasePrice: '',
    sellingPrice: '',
    lowStock: '0',
    trackSerial: false,
    warrantyMonths: '0',
    specs: '',
    openingStock: '0',
    openingCost: ''
  }
}

function fromProduct(p: ProductDto): FormState {
  return {
    name: p.name,
    partNo: p.partNo,
    modelNo: p.modelNo,
    categoryId: p.categoryId ? String(p.categoryId) : '',
    brandId: p.brandId ? String(p.brandId) : '',
    unitId: String(p.unitId),
    hsn: p.hsn,
    purchasePrice: formatPaise(p.purchasePricePaise).replace(/,/g, ''),
    sellingPrice: formatPaise(p.sellingPricePaise).replace(/,/g, ''),
    lowStock: formatQty(p.lowStockMilli),
    trackSerial: p.trackSerial,
    warrantyMonths: String(p.warrantyMonths),
    specs: p.specs,
    openingStock: '0',
    openingCost: ''
  }
}

export function ProductsPage() {
  const [products, setProducts] = useState<ProductDto[]>([])
  const [units, setUnits] = useState<UnitItem[]>([])
  const [categories, setCategories] = useState<NamedItem[]>([])
  const [brands, setBrands] = useState<NamedItem[]>([])
  const [search, setSearch] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [editing, setEditing] = useState<ProductDto | 'new' | null>(null)
  const [form, setForm] = useState<FormState | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(() => {
    unwrap(window.api.products.list({ search, includeInactive: showInactive })).then(setProducts, (e) => setError(e.message))
  }, [search, showInactive])

  useEffect(() => {
    const t = setTimeout(load, 150)
    return () => clearTimeout(t)
  }, [load])

  useEffect(() => {
    Promise.all([
      unwrap(window.api.masters.units()),
      unwrap(window.api.masters.categories()),
      unwrap(window.api.masters.brands())
    ]).then(
      ([u, c, b]) => {
        setUnits(u)
        setCategories(c)
        setBrands(b)
      },
      (e) => setError(e.message)
    )
  }, [])

  const isNew = editing === 'new'
  const existing = editing && editing !== 'new' ? editing : null
  const selectedUnit = useMemo(() => units.find((u) => String(u.id) === form?.unitId), [units, form?.unitId])

  function open(p: ProductDto | 'new') {
    setEditing(p)
    setForm(p === 'new' ? emptyForm(units) : fromProduct(p))
    setFormError(null)
  }

  function close() {
    setEditing(null)
    setForm(null)
  }

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => (f ? { ...f, [key]: value } : f))

  async function save(e?: FormEvent) {
    e?.preventDefault()
    if (!form || !editing) return
    setFormError(null)
    setSaving(true)
    try {
      const input = {
        name: form.name,
        partNo: form.partNo,
        modelNo: form.modelNo,
        categoryId: form.categoryId ? Number(form.categoryId) : null,
        brandId: form.brandId ? Number(form.brandId) : null,
        unitId: Number(form.unitId),
        hsn: form.hsn,
        purchasePricePaise: rupeesToPaise(form.purchasePrice || '0'),
        sellingPricePaise: rupeesToPaise(form.sellingPrice || '0'),
        lowStockMilli: qtyToMilli(form.lowStock || '0'),
        trackSerial: form.trackSerial,
        warrantyMonths: Number(form.warrantyMonths || '0'),
        specs: form.specs
      }
      if (editing === 'new') {
        const openingStockMilli = qtyToMilli(form.openingStock || '0')
        await unwrap(
          window.api.products.create({
            ...input,
            openingStockMilli,
            openingUnitCostPaise: rupeesToPaise(form.openingCost || form.purchasePrice || '0')
          })
        )
      } else {
        await unwrap(window.api.products.update(editing.id, input))
      }
      close()
      load()
    } catch (err) {
      setFormError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive() {
    if (!editing || editing === 'new') return
    try {
      await unwrap(window.api.products.setActive(editing.id, !editing.isActive))
      close()
      load()
    } catch (err) {
      setFormError((err as Error).message)
    }
  }

  async function quickAdd(kind: 'category' | 'brand', name: string): Promise<void> {
    if (kind === 'category') {
      const c = await unwrap(window.api.masters.createCategory(name))
      setCategories((list) => [...list, c].sort((a, b) => a.name.localeCompare(b.name)))
      set('categoryId', String(c.id))
    } else {
      const b = await unwrap(window.api.masters.createBrand(name))
      setBrands((list) => [...list, b].sort((x, y) => x.name.localeCompare(y.name)))
      set('brandId', String(b.id))
    }
  }

  return (
    <>
      <PageHeader
        title="Products"
        description="Every part and machine the shop sells. Stock changes only through purchases, bills and adjustments."
        actions={
          <Button onClick={() => open('new')} disabled={units.length === 0}>
            <Plus /> Add product
          </Button>
        }
      />
      {error && <Alert>{error}</Alert>}

      <Card>
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
          <div className="relative flex-1">
            <Search className="absolute top-2.5 left-3 size-4 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search by name, part number, model or brand"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              autoFocus
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            Show inactive
          </label>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">Product</th>
              <th className="px-4 py-2 font-medium">Part no.</th>
              <th className="px-4 py-2 font-medium">Brand</th>
              <th className="px-4 py-2 font-medium">Category</th>
              <th className="px-4 py-2 text-right font-medium">Selling price (₹)</th>
              <th className="px-4 py-2 text-right font-medium">Stock</th>
            </tr>
          </thead>
          <tbody>
            {products.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                  {search ? 'No products match your search.' : 'No products yet. Click "Add product" to start.'}
                </td>
              </tr>
            )}
            {products.map((p) => {
              const low = p.lowStockMilli > 0 && p.stockMilli <= p.lowStockMilli
              return (
                <tr
                  key={p.id}
                  onClick={() => open(p)}
                  className="cursor-pointer border-t border-slate-100 hover:bg-brand-50/50"
                >
                  <td className="px-4 py-2">
                    <div className="font-medium">{p.name}</div>
                    {p.modelNo && <div className="text-xs text-slate-500">Model {p.modelNo}</div>}
                  </td>
                  <td className="px-4 py-2 text-slate-600">{p.partNo}</td>
                  <td className="px-4 py-2 text-slate-600">{p.brandName}</td>
                  <td className="px-4 py-2 text-slate-600">{p.categoryName}</td>
                  <td className="tabular px-4 py-2 text-right">{formatPaise(p.sellingPricePaise)}</td>
                  <td className="tabular px-4 py-2 text-right">
                    <span className="mr-2">
                      {formatQty(p.stockMilli)} {p.unitName}
                    </span>
                    {!p.isActive ? <Badge>inactive</Badge> : low ? <Badge tone="warn">low</Badge> : null}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Card>

      <Modal
        open={!!form}
        wide
        title={isNew ? 'Add product' : 'Edit product'}
        onClose={close}
        footer={
          <>
            {existing && (
              <Button variant="outline" className="mr-auto" onClick={toggleActive}>
                {existing.isActive ? 'Make inactive' : 'Make active'}
              </Button>
            )}
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button onClick={() => save()} disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </>
        }
      >
        {form && (
          <form onSubmit={save} className="grid grid-cols-6 gap-4">
            <Field label="Product name *" className="col-span-4">
              <Input value={form.name} onChange={(e) => set('name', e.target.value)} autoFocus />
            </Field>
            <Field label="Unit *" className="col-span-2">
              <Select
                value={form.unitId}
                onChange={(e) => set('unitId', e.target.value)}
                disabled={!!existing && existing.stockMilli !== 0}
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Part number" className="col-span-2">
              <Input value={form.partNo} onChange={(e) => set('partNo', e.target.value)} />
            </Field>
            <Field label="Model number" className="col-span-2">
              <Input value={form.modelNo} onChange={(e) => set('modelNo', e.target.value)} />
            </Field>
            <Field label="HSN (optional)" className="col-span-2">
              <Input value={form.hsn} onChange={(e) => set('hsn', e.target.value)} placeholder="4, 6 or 8 digits" />
            </Field>
            <Field label="Category" className="col-span-3">
              <div className="flex gap-2">
                <Select value={form.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
                  <option value="">—</option>
                  {categories
                    .filter((c) => c.isActive || String(c.id) === form.categoryId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </Select>
                <QuickAdd label="category" onAdd={(n) => quickAdd('category', n)} />
              </div>
            </Field>
            <Field label="Brand" className="col-span-3">
              <div className="flex gap-2">
                <Select value={form.brandId} onChange={(e) => set('brandId', e.target.value)}>
                  <option value="">—</option>
                  {brands
                    .filter((b) => b.isActive || String(b.id) === form.brandId)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                </Select>
                <QuickAdd label="brand" onAdd={(n) => quickAdd('brand', n)} />
              </div>
            </Field>
            <Field label="Purchase price (₹)" hint="Last price from the wholesaler" className="col-span-2">
              <Input
                inputMode="decimal"
                value={form.purchasePrice}
                onChange={(e) => set('purchasePrice', e.target.value)}
              />
            </Field>
            <Field label="Selling price (₹)" className="col-span-2">
              <Input inputMode="decimal" value={form.sellingPrice} onChange={(e) => set('sellingPrice', e.target.value)} />
            </Field>
            <Field label="Low-stock alert at" hint={selectedUnit?.name} className="col-span-2">
              <Input inputMode="decimal" value={form.lowStock} onChange={(e) => set('lowStock', e.target.value)} />
            </Field>
            <div className="col-span-3 flex items-center gap-2 pt-5">
              <input
                id="trackSerial"
                type="checkbox"
                checked={form.trackSerial}
                onChange={(e) => set('trackSerial', e.target.checked)}
                disabled={!!existing && existing.stockMilli !== 0}
              />
              <label htmlFor="trackSerial" className="text-sm">
                Track serial numbers (motors, batteries, machines)
              </label>
            </div>
            <Field label="Warranty (months)" className="col-span-3">
              <Input
                inputMode="numeric"
                value={form.warrantyMonths}
                onChange={(e) => set('warrantyMonths', e.target.value.replace(/\D/g, ''))}
              />
            </Field>
            <Field label="Specifications" className="col-span-6">
              <Textarea value={form.specs} onChange={(e) => set('specs', e.target.value)} />
            </Field>
            {isNew && !form.trackSerial && (
              <>
                <Field label="Opening stock" hint="Stock already in the shop today" className="col-span-3">
                  <Input inputMode="decimal" value={form.openingStock} onChange={(e) => set('openingStock', e.target.value)} />
                </Field>
                <Field label="Opening stock cost per unit (₹)" hint="Leave blank to use the purchase price" className="col-span-3">
                  <Input inputMode="decimal" value={form.openingCost} onChange={(e) => set('openingCost', e.target.value)} />
                </Field>
              </>
            )}
            {existing && (
              <p className="col-span-6 text-xs text-slate-500">
                Stock: {formatQty(existing.stockMilli)} {existing.unitName} · Average cost ₹
                {formatPaise(existing.avgCostPaise)}. Stock changes only through purchases, bills and stock adjustments.
              </p>
            )}
            {formError && (
              <div className="col-span-6">
                <Alert>{formError}</Alert>
              </div>
            )}
            <button type="submit" className="hidden" />
          </form>
        )}
      </Modal>
    </>
  )
}

/** A "+" button that opens a small inline box to add a new category or brand. */
function QuickAdd({ label, onAdd }: { label: string; onAdd: (name: string) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [err, setErr] = useState<string | null>(null)

  async function add() {
    if (!name.trim()) return
    try {
      await onAdd(name)
      setName('')
      setErr(null)
      setOpen(false)
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <div className="relative">
      <Button type="button" variant="outline" size="icon" onClick={() => setOpen((o) => !o)} title={`Add ${label}`}>
        <Plus />
      </Button>
      {open && (
        <div className="absolute top-10 right-0 z-10 w-64 rounded-md border border-slate-200 bg-white p-3 shadow-lg">
          <Input
            autoFocus
            placeholder={`New ${label} name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                add()
              }
              if (e.key === 'Escape') {
                e.stopPropagation()
                setOpen(false)
              }
            }}
          />
          {err && <p className="mt-1 text-xs text-red-700">{err}</p>}
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={add}>
              Add
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
