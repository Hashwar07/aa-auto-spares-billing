import { useState, type FormEvent } from 'react'
import { ShieldCheck } from 'lucide-react'
import { Alert, Button, Card, Field, Input } from '@renderer/components/ui'
import { unwrap } from '@renderer/lib/utils'

/** First run: create the owner login and show the recovery key once. */
export function SetupPage({ onDone }: { onDone: () => void }) {
  const [shopName, setShopName] = useState('AA Auto Spares')
  const [username, setUsername] = useState('owner')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (password !== confirm) return setError('The two passwords do not match')
    setBusy(true)
    try {
      const r = await unwrap(window.api.auth.setup({ username, password, shopName }))
      setRecoveryKey(r.recoveryKey)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (recoveryKey) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <Card className="w-full max-w-md p-6">
          <div className="mb-3 flex items-center gap-2 text-emerald-700">
            <ShieldCheck className="size-5" />
            <h1 className="text-lg font-semibold">Setup complete</h1>
          </div>
          <p className="text-sm text-slate-600">
            Write down this recovery key and keep it somewhere safe. It is the only way to reset the password if you forget
            it. It will not be shown again.
          </p>
          <div className="my-4 rounded-md border border-dashed border-slate-300 bg-slate-50 py-4 text-center font-mono text-xl tracking-wider">
            {recoveryKey}
          </div>
          <label className="mb-4 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />I have written down the
            recovery key
          </label>
          <Button className="w-full" disabled={!saved} onClick={onDone}>
            Start using the app
          </Button>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex h-full items-center justify-center p-6">
      <Card className="w-full max-w-md p-6">
        <h1 className="text-lg font-semibold">Welcome to AA Auto Spares Billing</h1>
        <p className="mt-1 mb-5 text-sm text-slate-500">Create the owner login. Only this login can open the app.</p>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Shop name">
            <Input value={shopName} onChange={(e) => setShopName(e.target.value)} />
          </Field>
          <Field label="Username">
            <Input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
          </Field>
          <Field label="Password" hint="At least 6 characters">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Field label="Confirm password">
            <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Saving…' : 'Create owner login'}
          </Button>
        </form>
      </Card>
    </div>
  )
}
