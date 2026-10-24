import { useState } from 'react'
import { useAuth } from '../context/AuthContext'

export default function ChangePasswordPage() {
  const { auth, completePasswordChange, logout } = useAuth()
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (form.newPassword !== form.confirmPassword) {
      setError('The new passwords do not match.')
      return
    }

    setSaving(true)
    try {
      await completePasswordChange({
        currentPassword: form.currentPassword,
        newPassword: form.newPassword
      })
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Your password could not be changed.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 shadow-soft">
        <div className="text-sm font-semibold uppercase tracking-[0.2em] text-indigo-600">Account security</div>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Set a new password</h1>
        <p className="mt-3 text-sm text-slate-600">
          {auth?.user?.name ? `Hello ${auth.user.name}. ` : ''}
          Your temporary password must be changed before you can continue.
        </p>
        <form className="mt-6 space-y-4" onSubmit={submit}>
          <label className="block text-sm font-medium text-slate-700">
            Temporary password
            <input className="mt-1" type="password" autoComplete="current-password" required value={form.currentPassword} onChange={(event) => setForm({ ...form, currentPassword: event.target.value })} />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            New password
            <input className="mt-1" type="password" autoComplete="new-password" minLength={12} required value={form.newPassword} onChange={(event) => setForm({ ...form, newPassword: event.target.value })} />
            <span className="mt-1 block text-xs font-normal text-slate-500">Use at least 12 characters.</span>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Confirm new password
            <input className="mt-1" type="password" autoComplete="new-password" minLength={12} required value={form.confirmPassword} onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })} />
          </label>
          {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          <div className="flex gap-3">
            <button type="submit" className="glass-btn flex-1" disabled={saving}>{saving ? 'Saving…' : 'Change password'}</button>
            <button type="button" className="secondary-btn" onClick={logout}>Sign out</button>
          </div>
        </form>
      </section>
    </main>
  )
}
