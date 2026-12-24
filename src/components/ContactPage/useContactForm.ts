import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'

export type ContactValues = { name: string; email: string; phone: string; company: string; message: string; website: string }

const empty: ContactValues = { name: '', email: '', phone: '', company: '', message: '', website: '' }

/** Form state + server-side POST /api/contact submission with requestId deduplication. */
export function useContactForm() {
  const [values, setValues] = useState<ContactValues>(empty)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestIdRef = useRef<string>(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()))

  const onChange = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setValues((v) => ({ ...v, [e.target.name]: e.target.value }))

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    if (!values.name || !values.email || !values.phone || !values.message) {
      setError('Please fill out all required fields (*).')
      return
    }
    setBusy(true)
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, requestId: requestIdRef.current }),
      })
      const data = (await res.json()) as { ok?: boolean; error?: string }
      if (res.ok && data.ok) {
        setSent(true)
      } else {
        setError(data.error || 'Something went wrong while submitting the form. Please try again.')
      }
    } catch {
      setError('Network error. Please check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const reset = () => {
    setSent(false)
    setError(null)
    setValues(empty)
    requestIdRef.current = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())
  }

  return { values, sent, busy, error, onChange, onSubmit, reset }
}
