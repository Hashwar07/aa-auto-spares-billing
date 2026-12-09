import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Package, ShieldCheck } from 'lucide-react'
import type { BackupInfo, ProductDto, SettingsDto } from '@shared/api'
import { formatQty, formatRupees, lineAmount } from '@shared/money'
import { Alert, Card, PageHeader } from '@renderer/components/ui'
import { unwrap } from '@renderer/lib/utils'

function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
}

export function HomePage() {
  const [settings, setSettings] = useState<SettingsDto | null>(null)
  const [products, setProducts] = useState<ProductDto[]>([])
  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([
      unwrap(window.api.settings.get()),
      unwrap(window.api.products.list({})),
      unwrap(window.api.backup.list())
    ]).then(
      ([s, p, b]) => {
        setSettings(s)
        setProducts(p)
        setBackups(b)
      },
      (e) => setError(e.message)
    )
  }, [])

  const lowStock = products.filter((p) => p.lowStockMilli > 0 && p.stockMilli <= p.lowStockMilli)
  const stockValue = products.reduce((sum, p) => sum + lineAmount(p.avgCostPaise, Math.max(p.stockMilli, 0)), 0)
  const lastExternal = settings?.externalBackupFolder
    ? backups.find((b) => b.filePath.startsWith(settings.externalBackupFolder!))
    : undefined
  const externalStale = !lastExternal || daysSince(lastExternal.at) > 7

  return (
    <>
      <PageHeader title={settings?.shopName ?? 'Home'} description="Today at a glance" />
      {error && <Alert>{error}</Alert>}

      {externalStale && (
        <div className="mb-5">
          <Alert tone="warn">
            <span className="font-medium">No outside backup in the last 7 days.</span> Choose a pen drive or Google Drive
            folder in <Link to="/settings" className="underline">Settings → Backup</Link> so the data survives if this laptop
            fails.
          </Alert>
        </div>
      )}

      <div className="grid grid-cols-3 gap-4">
        <Card className="p-5">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Package className="size-4" /> Products
          </div>
          <div className="tabular mt-2 text-2xl font-semibold">{products.length}</div>
        </Card>
        <Card className="p-5">
          <div className="text-sm text-slate-500">Stock value (at cost)</div>
          <div className="tabular mt-2 text-2xl font-semibold">{formatRupees(stockValue)}</div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <ShieldCheck className="size-4" /> Last backup
          </div>
          <div className="mt-2 text-sm font-medium">
            {backups[0] ? new Date(backups[0].at).toLocaleString('en-IN') : 'None yet (made when you close the app)'}
          </div>
        </Card>
      </div>

      <Card className="mt-5">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3 font-medium">
          <AlertTriangle className="size-4 text-amber-600" /> Low stock ({lowStock.length})
        </div>
        {lowStock.length === 0 ? (
          <p className="px-5 py-4 text-sm text-slate-500">No products are at or below their low-stock level.</p>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              {lowStock.map((p) => (
                <tr key={p.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-5 py-2">{p.name}</td>
                  <td className="px-5 py-2 text-slate-500">{p.partNo}</td>
                  <td className="tabular px-5 py-2 text-right">
                    {formatQty(p.stockMilli)} {p.unitName} left (alert at {formatQty(p.lowStockMilli)})
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  )
}
