import { useEffect, useState, type FormEvent } from 'react'
import type { NamedItem, UnitItem } from '@shared/api'
import { Alert, Badge, Button, Card, CardHeader, Input, PageHeader } from '@renderer/components/ui'
import { unwrap } from '@renderer/lib/utils'

function NameList({
  title,
  description,
  items,
  onAdd
}: {
  title: string
  description: string
  items: NamedItem[]
  onAdd: (name: string) => Promise<void>
}) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      await onAdd(name)
      setName('')
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <Card>
      <CardHeader title={title} description={description} />
      <form onSubmit={submit} className="flex gap-2 border-b border-slate-200 px-5 py-3">
        <Input placeholder={`New ${title.toLowerCase().replace(/s$/, '')}`} value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" disabled={!name.trim()}>
          Add
        </Button>
      </form>
      {error && (
        <div className="px-5 pt-3">
          <Alert>{error}</Alert>
        </div>
      )}
      <ul className="max-h-96 overflow-y-auto">
        {items.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">None yet.</li>}
        {items.map((i) => (
          <li key={i.id} className="flex items-center justify-between border-b border-slate-100 px-5 py-2 text-sm last:border-0">
            {i.name}
            {!i.isActive && <Badge>inactive</Badge>}
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function CategoriesBrandsPage() {
  const [categories, setCategories] = useState<NamedItem[]>([])
  const [brands, setBrands] = useState<NamedItem[]>([])
  const [units, setUnits] = useState<UnitItem[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([
      unwrap(window.api.masters.categories()),
      unwrap(window.api.masters.brands()),
      unwrap(window.api.masters.units())
    ]).then(
      ([c, b, u]) => {
        setCategories(c)
        setBrands(b)
        setUnits(u)
      },
      (e) => setError(e.message)
    )
  }, [])

  return (
    <>
      <PageHeader title="Categories & Brands" description="Groups used to organise and search products." />
      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-3 gap-5">
        <NameList
          title="Categories"
          description="e.g. Belts, Bearings, Pumps"
          items={categories}
          onAdd={async (n) => {
            const c = await unwrap(window.api.masters.createCategory(n))
            setCategories((l) => [...l, c].sort((a, b) => a.name.localeCompare(b.name)))
          }}
        />
        <NameList
          title="Brands"
          description="e.g. Fenner, SKF, Kirloskar"
          items={brands}
          onAdd={async (n) => {
            const b = await unwrap(window.api.masters.createBrand(n))
            setBrands((l) => [...l, b].sort((x, y) => x.name.localeCompare(y.name)))
          }}
        />
        <Card>
          <CardHeader title="Units" description="Set up for you. Kg, Mtr and Ltr allow decimals." />
          <ul>
            {units.map((u) => (
              <li key={u.id} className="flex items-center justify-between border-b border-slate-100 px-5 py-2 text-sm last:border-0">
                {u.name}
                <span className="text-xs text-slate-500">{u.decimalsAllowed ? 'decimals allowed' : 'whole numbers'}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  )
}
