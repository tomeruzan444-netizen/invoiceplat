'use client'

import { useEffect, useState, useTransition } from 'react'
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
  const [canShareFiles, setCanShareFiles] = useState(false)

  // navigator.share קיים רק ב-HTTPS ובעיקר בנייד, ושיתוף קבצים
  // נתמך בתת-קבוצה נוספת. נבדק אחרי ההרכבה כדי לא לשבור SSR.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.canShare) return
    try {
      const probe = new File([new Blob(['x'])], 'x.pdf', { type: 'application/pdf' })
      setCanShareFiles(navigator.canShare({ files: [probe] }))
    } catch {
      setCanShareFiles(false)
    }
  }, [])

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

  /** @param recipient המספר שנרשם ביומן, או null כשהמשתמש בוחר נמען בעצמו */
  function openWhatsapp(url: string, recipient: string | null) {
    // חייב להיפתח באותו tick של הלחיצה: דפדפנים חוסמים window.open
    // שנקרא אחרי await.
    window.open(url, '_blank', 'noopener')
    startTransition(async () => {
      await logWhatsappSend(documentId, recipient ?? 'נבחר ידנית')
    })
  }

  /**
   * שיתוף דרך מערכת ההפעלה — בנייד זה מציג את וואטסאפ, טלגרם, מייל
   * וכל שאר האפליקציות, ומאפשר לבחור איש קשר מתוכן. כשהדפדפן תומך
   * בשיתוף קבצים, נשלח ה-PDF עצמו ולא רק הקישור.
   */
  async function shareNative() {
    try {
      if (canShareFiles) {
        const response = await fetch(pdfUrl)
        const blob = await response.blob()
        const file = new File([blob], `${share.shareTitle}.pdf`, {
          type: 'application/pdf',
        })
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: share.shareTitle })
          startTransition(async () => {
            await logWhatsappSend(documentId, 'שיתוף מערכת')
          })
          return
        }
      }

      await navigator.share({
        title: share.shareTitle,
        text: share.shareText,
        url: share.url,
      })
      startTransition(async () => {
        await logWhatsappSend(documentId, 'שיתוף מערכת')
      })
    } catch (err) {
      // ביטול על ידי המשתמש אינו שגיאה
      if ((err as Error)?.name !== 'AbortError') {
        setMessage({ ok: false, text: 'השיתוף נכשל. נסה את כפתור וואטסאפ.' })
      }
    }
  }

  async function copyLink() {
    await navigator.clipboard.writeText(share.url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const hasNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  return (
    <div className="card mt-4 p-4">
      <h2 className="mb-3 font-medium">שליחה ללקוח</h2>

      <div className="flex flex-wrap gap-2">
        {share.whatsappUrl && (
          <button
            type="button"
            onClick={() => openWhatsapp(share.whatsappUrl!, share.customerPhone)}
            className="btn-primary bg-green-600 hover:bg-green-700"
          >
            וואטסאפ ל{share.customerPhone}
          </button>
        )}

        <button
          type="button"
          onClick={() => openWhatsapp(share.whatsappPickerUrl, null)}
          className={
            share.whatsappUrl
              ? 'btn-ghost'
              : 'btn-primary bg-green-600 hover:bg-green-700'
          }
        >
          בחירת איש קשר בוואטסאפ
        </button>

        {hasNativeShare && (
          <button type="button" onClick={shareNative} className="btn-ghost">
            {canShareFiles ? 'שיתוף ה-PDF' : 'שיתוף'}
          </button>
        )}
      </div>

      {!share.whatsappUrl && (
        <p className="mt-2 text-xs text-slate-500">
          ללקוח אין מספר טלפון שמור, לכן וואטסאפ ייפתח עם רשימת אנשי הקשר.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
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
