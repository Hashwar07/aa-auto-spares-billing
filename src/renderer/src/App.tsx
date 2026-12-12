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
import { PartiesPage } from './pages/PartiesPage'
import { PartyLedgerPage } from './pages/PartyLedgerPage'
import { NewBillPage } from './pages/NewBillPage'
import { BillsPage } from './pages/BillsPage'
import { BillViewPage } from './pages/BillViewPage'
import { NewPurchasePage } from './pages/NewPurchasePage'
import { PurchasesPage, PurchaseViewPage } from './pages/PurchasesPage'
import { StockPage } from './pages/StockPage'
import { PaymentsPage } from './pages/PaymentsPage'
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
          <Route path="sales/new" element={<NewBillPage key="new" />} />
          <Route path="sales/:id/edit" element={<NewBillPage />} />
          <Route path="sales/:id" element={<BillViewPage />} />
          <Route path="sales" element={<BillsPage />} />
          <Route path="purchases/new" element={<NewPurchasePage />} />
          <Route path="purchases/:id" element={<PurchaseViewPage />} />
          <Route path="purchases" element={<PurchasesPage />} />
          <Route path="stock" element={<StockPage />} />
          <Route path="customers/:id" element={<PartyLedgerPage type="customer" />} />
          <Route path="customers" element={<PartiesPage type="customer" key="customer" />} />
          <Route path="vendors/:id" element={<PartyLedgerPage type="vendor" />} />
          <Route path="vendors" element={<PartiesPage type="vendor" key="vendor" />} />
          <Route path="payments" element={<PaymentsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
