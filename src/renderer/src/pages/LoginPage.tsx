import { useState, type FormEvent } from 'react'
import type { AuthStatus } from '@shared/api'
import { Alert, Button, Card, Field, Input } from '@renderer/components/ui'
import { unwrap } from '@renderer/lib/utils'

export function LoginPage({ onLoggedIn }: { onLoggedIn: (s: AuthStatus) => void }) {
  const [mode, setMode] = useState<'login' | 'reset'>('login')
  const [username, setUsername] = useState('owner')
  const [password, setPassword] = useState('')
  const [recoveryKey, setRecoveryKey] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submitLogin(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      onLoggedIn(await unwrap(window.api.auth.login(username, password)))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function submitReset(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await unwrap(window.api.auth.resetPassword({ recoveryKey, newPassword }))
      setInfo('Password changed. Log in with the new password.')
      setMode('login')
      setPassword('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full items-center justify-center bg-slate-100 p-6">
      <Card className="w-full max-w-sm p-6">
        <div className="mb-5">
          <div className="text-lg font-semibold text-brand-900">AA Auto Spares</div>
          <div className="text-sm text-slate-500">{mode === 'login' ? 'Log in to continue' : 'Reset password'}</div>
        </div>
        {info && (
          <div className="mb-4">
            <Alert tone="good">{info}</Alert>
          </div>
        )}
        {mode === 'login' ? (
          <form onSubmit={submitLogin} className="space-y-4">
            <Field label="Username">
              <Input value={username} onChange={(e) => setUsername(e.target.value)} />
            </Field>
            <Field label="Password">
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
            </Field>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" className="w-full" disabled={busy}>
              Log in
            </Button>
            <button
              type="button"
              className="w-full text-center text-xs text-slate-500 hover:text-slate-800"
              onClick={() => {
                setMode('reset')
                setError(null)
                setInfo(null)
              }}
            >
              Forgot password?
            </button>
          </form>
        ) : (
          <form onSubmit={submitReset} className="space-y-4">
            <Field label="Recovery key" hint="The key shown when the app was first set up">
              <Input value={recoveryKey} onChange={(e) => setRecoveryKey(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" />
            </Field>
            <Field label="New password">
              <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </Field>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" className="w-full" disabled={busy}>
              Set new password
            </Button>
            <button
              type="button"
              className="w-full text-center text-xs text-slate-500 hover:text-slate-800"
              onClick={() => {
                setMode('login')
                setError(null)
              }}
            >
              Back to login
            </button>
          </form>
        )}
      </Card>
    </div>
  )
}
