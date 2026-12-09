import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useEffect, type ComponentType } from 'react'
import {
  Boxes,
  FileText,
  Home,
  LogOut,
  Package,
  Plus,
  Receipt,
  Settings,
  ShoppingCart,
  Tags,
  Truck,
  Users,
  Wallet
} from 'lucide-react'
import { cn } from '@renderer/lib/utils'
import { Badge } from './ui'

interface NavItem {
  to: string
  label: string
  icon: ComponentType<{ className?: string }>
  soon?: boolean
}

const groups: { title: string; items: NavItem[] }[] = [
  { title: '', items: [{ to: '/', label: 'Home', icon: Home }] },
  {
    title: 'Sales',
    items: [
      { to: '/sales/new', label: 'New Bill', icon: Plus, soon: true },
      { to: '/sales', label: 'Bills', icon: Receipt, soon: true }
    ]
  },
  {
    title: 'Purchases',
    items: [
      { to: '/purchases/new', label: 'New Purchase', icon: ShoppingCart, soon: true },
      { to: '/purchases', label: 'Purchases', icon: FileText, soon: true }
    ]
  },
  { title: 'Stock', items: [{ to: '/stock', label: 'Stock', icon: Boxes, soon: true }] },
  {
    title: 'Parties',
    items: [
      { to: '/customers', label: 'Customers', icon: Users, soon: true },
      { to: '/vendors', label: 'Vendors', icon: Truck, soon: true },
      { to: '/payments', label: 'Payments', icon: Wallet, soon: true }
    ]
  },
  {
    title: 'Masters',
    items: [
      { to: '/products', label: 'Products', icon: Package },
      { to: '/categories', label: 'Categories & Brands', icon: Tags }
    ]
  },
  { title: '', items: [{ to: '/settings', label: 'Settings', icon: Settings }] }
]

export function Layout({ username, onLogout }: { username: string; onLogout: () => void }) {
  const navigate = useNavigate()

  // F2 opens a new bill from anywhere (SRS section 5).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault()
        navigate('/sales/new')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])

  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="text-base font-semibold text-brand-900">AA Auto Spares</div>
          <div className="text-xs text-slate-500">Billing &amp; Inventory</div>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-3">
          {groups.map((g, gi) => (
            <div key={gi} className="mb-3">
              {g.title && (
                <div className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">{g.title}</div>
              )}
              {g.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm',
                      isActive ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-700 hover:bg-slate-100'
                    )
                  }
                >
                  <item.icon className="size-4" />
                  <span className="flex-1">{item.label}</span>
                  {item.soon && <Badge className="px-1.5 text-[10px]">soon</Badge>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm">
          <span className="truncate text-slate-600">{username}</span>
          <button onClick={onLogout} className="flex items-center gap-1 text-slate-500 hover:text-slate-900" title="Log out">
            <LogOut className="size-4" /> Lock
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-8 py-6">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
