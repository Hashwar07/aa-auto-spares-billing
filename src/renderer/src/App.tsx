import { useCallback, useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import type { AuthStatus } from '@shared/api'
import { unwrap } from './lib/utils'
import { Layout } from './components/Layout'
import { SetupPage } from './pages/SetupPage'
import { LoginPage } from './pages/LoginPage'
import { HomePage } from './pages/HomePage'
import { ProductsPage } from './pages/ProductsPage'
import { CategoriesBrandsPage } from './pages/CategoriesBrandsPage'
import { SettingsPage } from './pages/SettingsPage'
import { ComingSoonPage } from './pages/ComingSoonPage'
import { useIdleLock } from './lib/useIdleLock'

export default function App() {
  const [status, setStatus] = useState<AuthStatus | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(() => {
    unwrap(window.api.auth.status()).then(setStatus, (e) => setError(e.message))
  }, [])

  useEffect(refresh, [refresh])

  const logout = useCallback(() => {
    unwrap(window.api.auth.logout()).then(setStatus, (e) => setError(e.message))
  }, [])

  useIdleLock(!!status?.loggedIn, logout)

  if (error) return <div className="p-8 text-red-700">Could not start: {error}</div>
  if (!status) return <div className="p-8 text-slate-500">Loading…</div>
  if (!status.hasOwner) return <SetupPage onDone={refresh} />
  if (!status.loggedIn) return <LoginPage onLoggedIn={setStatus} />

  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout username={status.username ?? ''} onLogout={logout} />}>
          <Route index element={<HomePage />} />
          <Route path="products" element={<ProductsPage />} />
          <Route path="categories" element={<CategoriesBrandsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="sales/new" element={<ComingSoonPage title="New Bill" />} />
          <Route path="sales" element={<ComingSoonPage title="Bills" />} />
          <Route path="purchases/new" element={<ComingSoonPage title="New Purchase" />} />
          <Route path="purchases" element={<ComingSoonPage title="Purchases" />} />
          <Route path="stock" element={<ComingSoonPage title="Stock" />} />
          <Route path="customers" element={<ComingSoonPage title="Customers" />} />
          <Route path="vendors" element={<ComingSoonPage title="Vendors" />} />
          <Route path="payments" element={<ComingSoonPage title="Payments" />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
