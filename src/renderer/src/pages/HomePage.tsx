import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Plus, ShoppingCart } from 'lucide-react'
import type { BackupInfo, DashboardDto, ProductDto, SettingsDto } from '@shared/api'
import { Alert, Button, Card, PageHeader } from '@renderer/components/ui'
import { unwrap } from '@renderer/lib/utils'
import { formatPaise, formatQty } from '@renderer/lib/format'

function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
}

function Stat({ label, value, sub, to, tone }: { label: string; value: string; sub?: string; to?: string; tone?: 'warn' }) {
  const body = (
    <Card className="h-full p-4 transition-colors hover:border-brand-200">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`tabular mt-1 text-xl font-semibold ${tone === 'warn' ? 'text-amber-700' : ''}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </Card>
  )
  return to ? <Link to={to}>{body}</Link> : body
}

export function HomePage() {
  const [settings, setSettings] = useState<SettingsDto | null>(null)
  const [dash, setDash] = useState<DashboardDto | null>(null)
  const [products, setProducts] = useState<ProductDto[]>([])
  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([
      unwrap(window.api.settings.get()),
      unwrap(window.api.app.dashboard()),
      unwrap(window.api.products.list({})),
      unwrap(window.api.backup.list())
    ]).then(
      ([s, d, p, b]) => {
        setSettings(s)
        setDash(d)
        setProducts(p)
        setBackups(b)
      },
      (e) => setError(e.message)
    )
  }, [])

  const lowStock = products.filter((p) => p.lowStockMilli > 0 && p.stockMilli <= p.lowStockMilli)
  const lastExternal = settings?.externalBackupFolder
    ? backups.find((b) => b.filePath.startsWith(settings.externalBackupFolder!))
    : undefined
  const externalStale = !lastExternal || daysSince(lastExternal.at) > 7

  return (
    <>
      <PageHeader
        title={settings?.shopName ?? 'Home'}
        description="Today at a glance"
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/purchases/new">
                <ShoppingCart /> New purchase
              </Link>
            </Button>
            <Button asChild>
              <Link to="/sales/new">
                <Plus /> New bill (F2)
              </Link>
            </Button>
          </>
        }
      />
      {error && <Alert>{error}</Alert>}

      {externalStale && (
        <div className="mb-5">
          <Alert tone="warn">
            <span className="font-medium">No outside backup in the last 7 days.</span> Choose a pen drive or Google Drive folder in{' '}
            <Link to="/settings" className="underline">
              Settings → Backup
            </Link>{' '}
            so the data survives if this laptop fails.
          </Alert>
        </div>
      )}

      {dash && (
        <div className="grid grid-cols-4 gap-4">
          <Stat label="Today's sales" value={`₹${formatPaise(dash.todaySalesPaise)}`} sub={`${dash.todayBills} bills`} to="/sales" />
          <Stat label="Received today" value={`₹${formatPaise(dash.todayCashInPaise)}`} sub="cash, UPI and bank" to="/payments" />
          <Stat label="This month's sales" value={`₹${formatPaise(dash.monthSalesPaise)}`} />
          <Stat label="This month's gross profit" value={`₹${formatPaise(dash.monthProfitPaise)}`} sub="sales minus cost, before expenses" />
          <Stat label="Due from customers" value={`₹${formatPaise(dash.receivablePaise)}`} to="/customers" tone={dash.receivablePaise ? 'warn' : undefined} />
          <Stat label="To pay vendors" value={`₹${formatPaise(dash.payablePaise)}`} to="/vendors" />
          <Stat label="Stock value (at cost)" value={`₹${formatPaise(dash.stockValuePaise)}`} to="/stock" />
          <Stat
            label="Last backup"
            value={backups[0] ? new Date(backups[0].at).toLocaleDateString('en-IN') : 'None yet'}
            sub={backups[0] ? new Date(backups[0].at).toLocaleTimeString('en-IN') : 'made when you close the app'}
            to="/settings"
          />
        </div>
      )}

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
