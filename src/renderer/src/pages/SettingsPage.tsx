import { useEffect, useState, type FormEvent } from 'react'
import { FolderOpen, HardDriveDownload } from 'lucide-react'
import type { AppInfo, BackupInfo, SettingsDto } from '@shared/api'
import { Alert, Badge, Button, Card, CardHeader, Field, Input, PageHeader, Select, Textarea } from '@renderer/components/ui'
import { unwrap } from '@renderer/lib/utils'

function sizeText(bytes: number): string {
  if (bytes === 0) return '—'
  return bytes > 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`
}

export function SettingsPage() {
  const [s, setS] = useState<SettingsDto | null>(null)
  const [rate, setRate] = useState('')
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    Promise.all([unwrap(window.api.settings.get()), unwrap(window.api.app.info()), unwrap(window.api.backup.list())]).then(
      ([settings, appInfo, list]) => {
        setS(settings)
        setRate((settings.compositionRateBp / 100).toString())
        setInfo(appInfo)
        setBackups(list)
      },
      (e) => setMessage({ tone: 'bad', text: e.message })
    )
  }, [])

  const set = <K extends keyof SettingsDto>(k: K, v: SettingsDto[K]) => setS((x) => (x ? { ...x, [k]: v } : x))

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!s) return
    setMessage(null)
    try {
      const rateNum = Number(rate || '0')
      if (!Number.isFinite(rateNum) || rateNum < 0 || rateNum > 100) throw new Error('Composition rate must be 0–100%')
      const saved = await unwrap(window.api.settings.update({ ...s, compositionRateBp: Math.round(rateNum * 100) }))
      setS(saved)
      setMessage({ tone: 'good', text: 'Settings saved.' })
    } catch (err) {
      setMessage({ tone: 'bad', text: (err as Error).message })
    }
  }

  async function backupNow() {
    setBusy(true)
    setMessage(null)
    try {
      const made = await unwrap(window.api.backup.now())
      setBackups(await unwrap(window.api.backup.list()))
      setMessage({ tone: 'good', text: `Backup saved to ${made.length} folder${made.length > 1 ? 's' : ''}.` })
    } catch (err) {
      setMessage({ tone: 'bad', text: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }

  async function chooseFolder() {
    try {
      const folder = await unwrap(window.api.backup.chooseExternalFolder())
      if (folder) set('externalBackupFolder', folder)
    } catch (err) {
      setMessage({ tone: 'bad', text: (err as Error).message })
    }
  }

  if (!s) return <PageHeader title="Settings" />

  return (
    <>
      <PageHeader title="Settings" description={info ? `Version ${info.version}` : undefined} />
      {message && (
        <div className="mb-4">
          <Alert tone={message.tone}>{message.text}</Alert>
        </div>
      )}

      <form onSubmit={save} className="space-y-5">
        <Card>
          <CardHeader title="Shop details" description="Printed at the top of every bill." />
          <div className="grid grid-cols-2 gap-4 p-5">
            <Field label="Shop name">
              <Input value={s.shopName} onChange={(e) => set('shopName', e.target.value)} />
            </Field>
            <Field label="GSTIN" hint="Dummy value until the real one is entered">
              <Input value={s.gstin} onChange={(e) => set('gstin', e.target.value.toUpperCase())} maxLength={15} />
            </Field>
            <Field label="Address line 1">
              <Input value={s.addressLine1} onChange={(e) => set('addressLine1', e.target.value)} />
            </Field>
            <Field label="Address line 2">
              <Input value={s.addressLine2} onChange={(e) => set('addressLine2', e.target.value)} />
            </Field>
            <Field label="City">
              <Input value={s.city} onChange={(e) => set('city', e.target.value)} />
            </Field>
            <Field label="Pincode">
              <Input value={s.pincode} onChange={(e) => set('pincode', e.target.value)} maxLength={6} />
            </Field>
            <Field label="Phone">
              <Input value={s.phone} onChange={(e) => set('phone', e.target.value)} />
            </Field>
            <Field label="Email">
              <Input value={s.email} onChange={(e) => set('email', e.target.value)} />
            </Field>
            <Field label="State">
              <Input value={`${s.stateName} (${s.stateCode})`} disabled />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="GST and bills" />
          <div className="grid grid-cols-2 gap-4 p-5">
            <Field label="GST scheme" hint="Composition: Bill of Supply, no GST charged to customers">
              <Select value={s.gstScheme} onChange={(e) => set('gstScheme', e.target.value as SettingsDto['gstScheme'])} disabled>
                <option value="composition">Composition</option>
                <option value="regular">Regular (not enabled yet)</option>
              </Select>
            </Field>
            <Field label="Composition tax rate (%)" hint="Confirm with the accountant. Used for the quarterly turnover report.">
              <Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
            </Field>
            <Field label="Round bill total to the nearest rupee">
              <Select
                value={s.roundOffToRupee ? 'yes' : 'no'}
                onChange={(e) => set('roundOffToRupee', e.target.value === 'yes')}
              >
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </Select>
            </Field>
            <Field label="Lock the app after (minutes idle)" hint="0 = never">
              <Input
                inputMode="numeric"
                value={String(s.idleLockMinutes)}
                onChange={(e) => set('idleLockMinutes', Number(e.target.value.replace(/\D/g, '') || '0'))}
              />
            </Field>
            <Field label="Bill footer" className="col-span-2">
              <Input value={s.billFooter} onChange={(e) => set('billFooter', e.target.value)} />
            </Field>
            <Field label="Terms printed on bills" className="col-span-2">
              <Textarea value={s.billTerms} onChange={(e) => set('billTerms', e.target.value)} />
            </Field>
          </div>
        </Card>

        <div className="flex justify-end">
          <Button type="submit">Save settings</Button>
        </div>
      </form>

      <Card className="mt-5">
        <CardHeader
          title="Backup"
          description="A backup is made automatically once a day when the app closes. Keep a second copy outside this laptop."
          action={
            <Button onClick={backupNow} disabled={busy}>
              <HardDriveDownload /> {busy ? 'Backing up…' : 'Backup now'}
            </Button>
          }
        />
        <div className="space-y-3 p-5 text-sm">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="font-medium">Second backup folder</div>
              <div className="text-slate-500">{s.externalBackupFolder ?? 'Not set (recommended: pen drive or Google Drive folder)'}</div>
            </div>
            <Button variant="outline" onClick={chooseFolder}>
              <FolderOpen /> Choose folder
            </Button>
          </div>
          {info && (
            <div className="text-slate-500">
              Main backup folder: <span className="font-mono text-xs">{info.backupFolder}</span>
            </div>
          )}
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-5 py-2 font-medium">When</th>
              <th className="px-5 py-2 font-medium">Type</th>
              <th className="px-5 py-2 font-medium">File</th>
              <th className="px-5 py-2 text-right font-medium">Size</th>
            </tr>
          </thead>
          <tbody>
            {backups.length === 0 && (
              <tr>
                <td colSpan={4} className="px-5 py-4 text-slate-500">
                  No backups yet.
                </td>
              </tr>
            )}
            {backups.slice(0, 15).map((b, i) => (
              <tr key={i} className="border-t border-slate-100">
                <td className="px-5 py-2">{new Date(b.at).toLocaleString('en-IN')}</td>
                <td className="px-5 py-2">
                  <Badge tone={b.kind === 'auto' ? 'neutral' : 'brand'}>{b.kind.replace('_', ' ')}</Badge>
                </td>
                <td className="max-w-md truncate px-5 py-2 font-mono text-xs text-slate-600" title={b.filePath}>
                  {b.filePath}
                </td>
                <td className="tabular px-5 py-2 text-right">{sizeText(b.sizeBytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  )
}
