import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import type { PartyDto, ProductDto } from '@shared/api'
import { cn, unwrap } from '@renderer/lib/utils'
import { formatPaise, formatQty } from '@renderer/lib/format'
import { Input } from './ui'

export interface PickerHandle {
  focus: () => void
}

/** Type a product name, part number or brand; arrows + Enter pick it. */
export const ProductPicker = forwardRef<
  PickerHandle,
  { onPick: (p: ProductDto) => void; placeholder?: string; showCost?: boolean }
>(function ProductPicker({ onPick, placeholder, showCost }, ref) {
  const [q, setQ] = useState('')
  const [items, setItems] = useState<ProductDto[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus() }))

  useEffect(() => {
    if (!q.trim()) {
      setItems([])
      return
    }
    let stale = false
    const t = setTimeout(() => {
      unwrap(window.api.products.list({ search: q })).then((list) => {
        if (stale) return
        setItems(list.slice(0, 12))
        setActive(0)
        setOpen(true)
      })
    }, 120)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [q])

  function pick(p: ProductDto) {
    onPick(p)
    setQ('')
    setItems([])
    setOpen(false)
  }

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-slate-400" />
      <Input
        ref={input}
        className="pl-9"
        value={q}
        placeholder={placeholder ?? 'Type product name or part number, then Enter'}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => items.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((a) => Math.min(a + 1, items.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(a - 1, 0))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (items[active]) pick(items[active])
          } else if (e.key === 'Escape') {
            setOpen(false)
          }
        }}
      />
      {open && q.trim() && (
        <div className="absolute z-20 mt-1 max-h-80 w-full overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg">
          {items.length === 0 && <div className="px-3 py-2 text-sm text-slate-500">No product found</div>}
          {items.map((p, i) => (
            <button
              type="button"
              key={p.id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(p)}
              onMouseEnter={() => setActive(i)}
              className={cn('flex w-full items-center gap-3 px-3 py-2 text-left text-sm', i === active && 'bg-brand-50')}
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{p.name}</div>
                <div className="truncate text-xs text-slate-500">
                  {[p.partNo, p.brandName, p.modelNo].filter(Boolean).join(' · ')}
                  {p.trackSerial ? ' · serial nos.' : ''}
                </div>
              </div>
              <div className="tabular text-right text-xs">
                <div className="font-medium">
                  ₹{formatPaise(showCost ? p.purchasePricePaise : p.sellingPricePaise)}
                </div>
                <div className={p.stockMilli <= 0 ? 'text-red-600' : 'text-slate-500'}>
                  Stock {formatQty(p.stockMilli)} {p.unitName}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
})

/** Search customers or vendors by name or phone. */
export function PartyPicker({
  type,
  value,
  onChange,
  autoFocus
}: {
  type: 'customer' | 'vendor'
  value: PartyDto | null
  onChange: (p: PartyDto) => void
  autoFocus?: boolean
}) {
  const [q, setQ] = useState('')
  const [items, setItems] = useState<PartyDto[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  useEffect(() => {
    if (!open) return
    let stale = false
    const t = setTimeout(() => {
      const call = type === 'customer' ? window.api.customers.list(q, false) : window.api.vendors.list(q, false)
      unwrap(call).then((list) => {
        if (stale) return
        setItems(list.slice(0, 15))
        setActive(0)
      })
    }, 100)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [q, open, type])

  function pick(p: PartyDto) {
    onChange(p)
    setQ('')
    setOpen(false)
  }

  return (
    <div className="relative">
      <Input
        value={open ? q : (value?.name ?? '')}
        placeholder={type === 'customer' ? 'Search customer by name or phone' : 'Search vendor by name or phone'}
        autoFocus={autoFocus}
        onFocus={() => {
          setQ('')
          setOpen(true)
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((a) => Math.min(a + 1, items.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(a - 1, 0))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (items[active]) pick(items[active])
            ;(e.target as HTMLInputElement).blur()
          } else if (e.key === 'Escape') {
            setOpen(false)
            ;(e.target as HTMLInputElement).blur()
          }
        }}
      />
      {open && (
        <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg">
          {items.length === 0 && <div className="px-3 py-2 text-sm text-slate-500">No match</div>}
          {items.map((p, i) => (
            <button
              type="button"
              key={p.id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(p)}
              onMouseEnter={() => setActive(i)}
              className={cn('flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm', i === active && 'bg-brand-50')}
            >
              <span>
                <span className="font-medium">{p.name}</span>
                {p.phone && <span className="ml-2 text-xs text-slate-500">{p.phone}</span>}
              </span>
              {p.balancePaise !== 0 && (
                <span className={cn('tabular text-xs', p.balancePaise > 0 ? 'text-amber-700' : 'text-emerald-700')}>
                  {p.balancePaise > 0 ? 'Due' : 'Advance'} ₹{formatPaise(Math.abs(p.balancePaise))}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
