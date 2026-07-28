'use client'

import { useState, useTransition } from 'react'
import {
  logWhatsappSend,
  sendByEmail,
  type ShareInfo,
} from '@/app/(app)/documents/[id]/send-actions'

interface Props {
  documentId: string
  share: ShareInfo
  pdfUrl: string
}

export function SendPanel({ documentId, share, pdfUrl }: Props) {
  const [email, setEmail] = useState(share.customerEmail ?? '')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const [copied, setCopied] = useState(false)

  function submitEmail() {
    setMessage(null)
    startTransition(async () => {
      const result = await sendByEmail(documentId, email.trim())
      setMessage(
        result.ok
          ? { ok: true, text: `נשלח אל ${email.trim()}` }
          : { ok: false, text: result.error }
      )
    })
  }

  function openWhatsapp() {
    if (!share.whatsappUrl) return
    // נפתח מיד: דפדפנים חוסמים window.open שנקרא אחרי await
    window.open(share.whatsappUrl, '_blank', 'noopener')
    startTransition(async () => {
      await logWhatsappSend(documentId, share.customerPhone!)
    })
  }

  async function copyLink() {
    await navigator.clipboard.writeText(share.url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="card mt-4 p-4">
      <h2 className="mb-3 font-medium">שליחה ללקוח</h2>

      <div className="flex flex-wrap gap-2">
        {share.whatsappUrl ? (
          <button type="button" onClick={openWhatsapp} className="btn-primary bg-green-600 hover:bg-green-700">
            שליחה בוואטסאפ
          </button>
        ) : (
          <span className="rounded-lg bg-slate-100 px-4 py-2.5 text-sm text-slate-500">
            אין מספר טלפון ללקוח
          </span>
        )}

        <a href={pdfUrl} target="_blank" rel="noopener" className="btn-ghost">
          צפייה ב-PDF
        </a>
        <a href={`${pdfUrl}?download=1`} className="btn-ghost">
          הורדה
        </a>
        <button type="button" onClick={copyLink} className="btn-ghost">
          {copied ? 'הקישור הועתק' : 'העתק קישור'}
        </button>
      </div>

      <div className="mt-4 border-t border-slate-100 pt-4">
        <label htmlFor="send-email" className="mb-1.5 block text-sm font-medium text-slate-700">
          שליחה במייל
        </label>
        <div className="flex gap-2">
          <input
            id="send-email"
            type="email"
            dir="ltr"
            className="field text-left"
            placeholder="customer@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button
            type="button"
            onClick={submitEmail}
            disabled={pending || !email.includes('@')}
            className="btn-primary shrink-0"
          >
            {pending ? 'שולח…' : 'שלח'}
          </button>
        </div>
      </div>

      {message && (
        <p
          role="status"
          className={`mt-3 text-sm ${message.ok ? 'text-green-700' : 'text-red-700'}`}
        >
          {message.text}
        </p>
      )}
    </div>
  )
}
