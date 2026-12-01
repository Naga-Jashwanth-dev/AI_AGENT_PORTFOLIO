import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getCurrentAccount } from '@/lib/auth/admin'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { AdminDashboard } from '@/components/admin-dashboard'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Admin dashboard | INFINITY CODERS AI',
  description: 'Manage registered accounts, candidate portfolios, and AI chat history created with INFINITY CODERS AI.',
  robots: { index: false, follow: false },
}

export default async function AdminPage() {
  const { authenticated, account } = await getCurrentAccount()
  if (!authenticated) redirect('/login')

  if (!canAccessAdmin(account)) {
    return (
      <main className="admin-shell">
        <section className="admin-access-denied" aria-labelledby="admin-denied-title">
          <span className="admin-kicker">RESTRICTED AREA</span>
          <h1 id="admin-denied-title">Administrator access required</h1>
          <p>This dashboard is limited to the INFINITY CODERS AI administrator account.</p>
          <a href="/">Return to your workspace</a>
        </section>
      </main>
    )
  }

  return <AdminDashboard adminName="INFINITY CODERS" adminEmail={account.email} />
}
