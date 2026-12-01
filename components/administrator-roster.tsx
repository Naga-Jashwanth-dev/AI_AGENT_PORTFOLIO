'use client'

import { ShieldCheck } from 'lucide-react'
import { ADMINISTRATOR_CONTACTS } from '@/lib/auth/admin-policy'

export function AdministratorRoster({ showHelp = true }: { showHelp?: boolean }) {
  return (
    <section className="agent-admin-roster" aria-labelledby="administrator-roster-title">
      <div>
        <p className="agent-admin-roster-label">ADMINISTRATOR CONTACTS</p>
        <h2 id="administrator-roster-title">Administrators</h2>
        {showHelp && (
          <p className="agent-admin-roster-help">For any problems or queries, please contact the admins below or click an admin&apos;s name to email them.</p>
        )}
      </div>
      <ul>
        {ADMINISTRATOR_CONTACTS.map(({ name, email }) => (
          <li key={email}>
            <ShieldCheck aria-hidden="true" />
            <a href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}`} target="_blank" rel="noopener noreferrer" aria-label={`Email ${name} at ${email}`}>
              {name}
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
