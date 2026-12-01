'use client'

import { useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { Archive, Download, LockKeyhole, RotateCcw, Upload } from 'lucide-react'

type RestoreResult = {
  matchedAccounts: number
  createdAccounts: number
  restoredCredentialAccounts: number
  accountsRequiringPasswordReset: number
  unmatchedEmails: string[]
  imported: {
    profiles: number
    conversations: number
    messages: number
    shares: number
    uploads: number
    portfolios: number
    resumes: number
    activities: number
    membershipPlans: number
    memberships: number
    membershipUsage: number
    razorpayPlanMappings: number
    portfolioTemplates: number
    membershipPlanPortfolioTemplates: number
    razorpayPayments: number
  }
  skippedRecords: number
}

type AutomaticBackup = { backupPath: string; createdAt: string; size: number }
type AutomaticBackupList = { backups: AutomaticBackup[] }

async function getErrorMessage(response: Response, fallback: string) {
  const payload: unknown = await response.json().catch(() => null)
  return payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
    ? payload.error
    : fallback
}

async function loadAutomaticBackups(url: string): Promise<AutomaticBackupList> {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
  if (!response.ok) throw new Error(await getErrorMessage(response, 'Automatic backups are not available.'))
  return response.json() as Promise<AutomaticBackupList>
}

function restoreSummary(restored: RestoreResult) {
  const { imported } = restored
  const counts = `${restored.matchedAccounts} matched accounts, ${restored.createdAccounts} new accounts (${restored.restoredCredentialAccounts} password hashes restored), ${imported.profiles} profiles, ${imported.conversations} conversations, ${imported.messages} messages, ${imported.shares} shared chats, ${imported.uploads} uploaded files, ${imported.portfolios} portfolios, ${imported.resumes} resumes, ${imported.activities} activity records, ${imported.membershipPlans} membership plans, ${imported.memberships} memberships, ${imported.membershipUsage} usage counters, ${imported.razorpayPlanMappings} payment plan mappings, ${imported.portfolioTemplates} portfolio templates, ${imported.membershipPlanPortfolioTemplates} plan-template assignments, and ${imported.razorpayPayments} payment ledger entries`
  const skipped = restored.unmatchedEmails.length || restored.skippedRecords
    ? ` ${restored.unmatchedEmails.length} ambiguous account(s) could not be matched and ${restored.skippedRecords} associated record(s) were skipped.`
    : ''
  const passwordResets = restored.accountsRequiringPasswordReset
    ? ` ${restored.accountsRequiringPasswordReset} newly created account(s) need a password reset or identity-provider re-link because the archive had no password hash.`
    : ''
  return `${counts} restored.${skipped}${passwordResets}`
}

export function AdminDataBackup({ onRestore }: { onRestore: () => Promise<unknown> }) {
  const [passphrase, setPassphrase] = useState('')
  const [backupFile, setBackupFile] = useState<File | null>(null)
  const [busy, setBusy] = useState<'export' | 'import' | 'automatic' | null>(null)
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null)
  const { data: automaticBackups, error: automaticBackupError, mutate: refreshAutomaticBackups } = useSWR<AutomaticBackupList>(
    '/api/admin/data-backup',
    loadAutomaticBackups,
    { revalidateOnFocus: false },
  )

  async function exportBackup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (passphrase.length < 12) {
      setNotice({ message: 'Use a backup passphrase with at least 12 characters.', error: true })
      return
    }

    setBusy('export')
    setNotice(null)
    try {
      const response = await fetch('/api/admin/data-backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ action: 'export', passphrase }),
      })
      if (!response.ok) throw new Error(await getErrorMessage(response, 'The backup could not be created.'))
      const file = await response.blob()
      const objectUrl = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = `infinity-coders-backup-${new Date().toISOString().slice(0, 10)}.zip`
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000)
      setNotice({ message: 'Encrypted backup downloaded. Keep the file and passphrase in separate secure locations.', error: false })
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : 'The backup could not be created.', error: true })
    } finally {
      setPassphrase('')
      setBusy(null)
    }
  }

  async function importBackup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!backupFile) {
      setNotice({ message: 'Choose a ZIP or legacy .icbackup file to restore.', error: true })
      return
    }
    if (backupFile.size > 65 * 1024 * 1024) {
      setNotice({ message: 'Choose a backup file smaller than 65 MB.', error: true })
      return
    }
    if (passphrase.length < 12) {
      setNotice({ message: 'Enter the passphrase used when this backup was created.', error: true })
      return
    }
    if (!window.confirm('Restore this archive into the current database? Accounts are matched by email. Matching accounts will have their saved profile, admin role, verification/ban state, and password hash restored; missing accounts and their password hashes will be added. Membership plans, subscriptions, usage counters, portfolio templates, template assignments, and payment history will be merged; payment IDs are restored idempotently. Chat, shared chat, activity, portfolio, resume, and uploaded-file records are added, so importing the same archive twice can create duplicates. Shared links get new tokens. Sessions, API keys, OAuth tokens, and deployment secrets are not restored.')) return

    setBusy('import')
    setNotice(null)
    try {
      const formData = new FormData()
      formData.set('action', 'import')
      formData.set('passphrase', passphrase)
      formData.set('archive', backupFile, backupFile.name)
      const response = await fetch('/api/admin/data-backup', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        body: formData,
      })
      if (!response.ok) throw new Error(await getErrorMessage(response, 'The backup could not be restored.'))
      const result = await response.json() as { restored: RestoreResult }
      await onRestore().catch(() => undefined)
      setNotice({ message: `Restore complete: ${restoreSummary(result.restored)}`, error: false })
      await refreshAutomaticBackups()
      setBackupFile(null)
      const fileInput = document.getElementById('admin-backup-file')
      if (fileInput instanceof HTMLInputElement) fileInput.value = ''
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : 'The backup could not be restored.', error: true })
    } finally {
      setPassphrase('')
      setBusy(null)
    }
  }

  async function restoreAutomaticBackup(backup: AutomaticBackup) {
    if (!window.confirm('Restore this scheduled backup? Accounts are matched by email. Matching accounts will have their saved profile, admin role, verification/ban state, and password hash restored; missing accounts and their password hashes will be added. Membership plans, subscriptions, usage counters, portfolio templates, template assignments, and payment history will be merged; payment IDs are restored idempotently. Chat, portfolio, resume, activity, and uploaded-file records are added, so restoring the same snapshot twice can create duplicates. Shared links get new tokens. Sessions, API keys, OAuth tokens, and deployment secrets are not restored.')) return

    setBusy('automatic')
    setNotice(null)
    try {
      const response = await fetch('/api/admin/data-backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ action: 'restore-automatic', backupPath: backup.backupPath }),
      })
      if (!response.ok) throw new Error(await getErrorMessage(response, 'The scheduled backup could not be restored.'))
      const result = await response.json() as { restored: RestoreResult }
      await onRestore().catch(() => undefined)
      setNotice({ message: `Restore complete: ${restoreSummary(result.restored)}`, error: false })
      await refreshAutomaticBackups()
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : 'The scheduled backup could not be restored.', error: true })
    } finally {
      setPassphrase('')
      setBusy(null)
    }
  }

  return (
    <section className="admin-backup-card" aria-labelledby="admin-backup-title">
      <div className="admin-backup-heading">
        <div className="admin-backup-icon"><Archive aria-hidden="true" /></div>
        <div>
          <p className="admin-kicker">PORTABLE DATA</p>
          <h2 id="admin-backup-title">Encrypted workspace backup</h2>
          <p>Move account profiles and password hashes, chat and shared-chat history, activity, portfolios, resumes, membership plans, subscriptions, usage counters, portfolio template configuration, Razorpay payment history, and uploaded files between compatible deployments.</p>
          <p>The encrypted ZIP contains data, not runnable application code. Restore it here with its passphrase; a new deployment also needs the matching app source and separately configured environment variables.</p>
        </div>
      </div>

      <label className="admin-backup-passphrase" htmlFor="admin-backup-passphrase">
        <span>Backup passphrase <small>12 characters minimum</small></span>
        <input
          id="admin-backup-passphrase"
          type="password"
          autoComplete="new-password"
          value={passphrase}
          onChange={(event) => setPassphrase(event.target.value)}
          minLength={12}
          maxLength={256}
          aria-describedby="admin-backup-security-note"
        />
      </label>

      <div className="admin-backup-actions">
        <form onSubmit={exportBackup}>
          <p>Download an encrypted ZIP. Keep the passphrase separate; it is never stored.</p>
          <button type="submit" className="admin-backup-button" disabled={busy !== null || passphrase.length < 12}>
            <Download aria-hidden="true" />{busy === 'export' ? 'Preparing backup…' : 'Export workspace backup'}
          </button>
        </form>
        <form onSubmit={importBackup}>
          <label htmlFor="admin-backup-file">Restore ZIP or legacy .icbackup</label>
          <input id="admin-backup-file" type="file" accept=".zip,.icbackup,application/zip,application/json" onChange={(event) => setBackupFile(event.target.files?.[0] ?? null)} disabled={busy !== null} />
          <button type="submit" className="admin-backup-button is-secondary" disabled={busy !== null || !backupFile || passphrase.length < 12}>
            <Upload aria-hidden="true" />{busy === 'import' ? 'Restoring archive…' : 'Restore into this database'}
          </button>
        </form>
      </div>

      <section className="admin-backup-snapshots" aria-labelledby="admin-backup-snapshots-title">
        <div className="admin-backup-snapshots-heading">
          <div>
          <h3 id="admin-backup-snapshots-title">Daily automatic backups</h3>
          <p>Encrypted snapshots run daily in production and are stored in private Blob storage for administrator-only access. The latest 100 are listed; legacy encrypted snapshots remain restorable during migration.</p>
          <p>For payment audit history, configure your Razorpay webhook URL as <code>/api/razorpay/webhook</code> and enable <code>subscription.charged</code> and <code>payment.captured</code>. Set the matching webhook secret in the deployment environment.</p>
          </div>
          <button type="button" className="admin-backup-button is-secondary" onClick={() => void refreshAutomaticBackups()} disabled={busy !== null}>
            <RotateCcw aria-hidden="true" />Refresh
          </button>
        </div>
        {automaticBackupError ? (
          <p className="admin-backup-snapshot-state" role="status">Automatic backups are not available in this environment yet.</p>
        ) : !automaticBackups ? (
          <p className="admin-backup-snapshot-state" role="status">Loading scheduled backups…</p>
        ) : automaticBackups.backups.length === 0 ? (
          <p className="admin-backup-snapshot-state" role="status">No scheduled snapshots yet. The first is created by the next daily run after deployment.</p>
        ) : (
          <ul className="admin-backup-snapshot-list">
            {automaticBackups.backups.map((backup) => {
              const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(backup.createdAt))
              return (
                <li key={backup.backupPath}>
                  <div>
                    <time dateTime={backup.createdAt}>{dateLabel}</time>
                    <span>{(backup.size / (1024 * 1024)).toFixed(1)} MB</span>
                  </div>
                  <button
                    type="button"
                    className="admin-backup-button is-secondary"
                    onClick={() => void restoreAutomaticBackup(backup)}
                    disabled={busy !== null}
                    aria-label={`Restore automatic backup from ${dateLabel}`}
                  >
                    <RotateCcw aria-hidden="true" />{busy === 'automatic' ? 'Restoring…' : 'Restore'}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <p id="admin-backup-security-note" className="admin-backup-security"><LockKeyhole aria-hidden="true" />AES-256-GCM encryption. Account roles and credential password hashes are included; readable passwords are never stored. Restored share links receive new tokens. Active sessions, API keys, OAuth tokens, and deployment secrets stay outside the archive and must be configured in the deployment environment. Keep DATA_BACKUP_ENCRYPTION_KEY stable and stored securely outside the ZIP; changing it prevents older automatic snapshots from decrypting. Uploaded files are embedded in the encrypted archive and copied into the destination Blob store on restore.</p>
      {notice && <p className={`admin-backup-notice${notice.error ? ' is-error' : ''}`} role={notice.error ? 'alert' : 'status'} aria-live="polite">{notice.message}</p>}
    </section>
  )
}
