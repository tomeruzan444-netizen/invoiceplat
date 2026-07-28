'use server'

import { revalidatePath } from 'next/cache'
import { createClient, getActiveBusiness } from '@/lib/supabase/server'
import { renderDocumentPdf } from '@/lib/pdf/render'
import type { PrintableDocument } from '@/lib/pdf/template'
import { normalizePhone } from '@/lib/calc'
import { DOC_TYPE_LABEL } from '@/lib/types'

export interface ShareInfo {
  token: string
  url: string
  /** שליחה ישירה למספר של הלקוח. null אם אין לו טלפון תקין */
  whatsappUrl: string | null
  /** פתיחת וואטסאפ עם בורר אנשי הקשר, בלי נמען קבוע */
  whatsappPickerUrl: string
  /** טקסט ההודעה, לשיתוף דרך מערכת ההפעלה */
  shareText: string
  shareTitle: string
  customerEmail: string | null
  customerPhone: string | null
}

function baseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000')
  )
}

/** טקסט ההודעה שהלקוח מקבל. קצר בכוונה — ארוך מדי נקרא כספאם. */
function messageText(business: string, docLabel: string, number: string, url: string) {
  return `שלום, מצורפת ${docLabel} ${number} מ${business}.\n${url}`
}

/**
 * מכין את הקישור לשיתוף. נקרא בעת פתיחת המסמך.
 * הטוקן יציב — קריאה חוזרת מחזירה את אותו קישור.
 */
export async function getShareInfo(documentId: string): Promise<ShareInfo | null> {
  const ctx = await getActiveBusiness()
  if (!ctx) return null

  const supabase = await createClient()

  const { data: token, error } = await supabase.rpc('get_or_create_document_link', {
    p_document_id: documentId,
  })
  if (error || !token) return null

  const { data: doc } = await supabase
    .from('documents')
    .select('doc_type, display_number, customer_snapshot')
    .eq('id', documentId)
    .maybeSingle()

  if (!doc) return null

  const url = `${baseUrl()}/d/${token}`
  const snapshot = (doc.customer_snapshot ?? {}) as { email?: string; phone?: string }
  const phone = normalizePhone(snapshot.phone)

  const label = DOC_TYPE_LABEL[doc.doc_type as keyof typeof DOC_TYPE_LABEL]
  const text = messageText(ctx.business.name, label, doc.display_number, url)
  const encoded = encodeURIComponent(text)

  return {
    token,
    url,
    // wa.me פותח את וואטסאפ עם ההודעה מוכנה. אין צורך ב-API של Meta
    // ולא באישור תבנית — המשתמש לוחץ "שלח" בעצמו.
    whatsappUrl: phone ? `https://wa.me/${phone.replace('+', '')}?text=${encoded}` : null,
    // אותו מנגנון בלי מספר: וואטסאפ פותח את רשימת אנשי הקשר
    // ומאפשר לבחור למי לשלוח, כולל קבוצות.
    whatsappPickerUrl: `https://wa.me/?text=${encoded}`,
    shareText: text,
    shareTitle: `${label} ${doc.display_number}`,
    customerEmail: snapshot.email ?? null,
    customerPhone: phone,
  }
}

export type SendResult = { ok: true } | { ok: false; error: string }

/**
 * שליחת המסמך במייל, עם ה-PDF מצורף.
 *
 * כל ניסיון נרשם ב-document_sends — גם כשנכשל. בלי הרישום אין
 * דרך לענות ללקוח ששואל "שלחת לי?".
 */
export async function sendByEmail(
  documentId: string,
  recipient: string
): Promise<SendResult> {
  const ctx = await getActiveBusiness()
  if (!ctx) return { ok: false, error: 'לא נמצא עסק פעיל' }

  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.MAIL_FROM
  if (!apiKey || !from) {
    return {
      ok: false,
      error: 'שליחת מייל אינה מוגדרת. חסר RESEND_API_KEY או MAIL_FROM.',
    }
  }

  const supabase = await createClient()

  const { data: send } = await supabase
    .from('document_sends')
    .insert({
      business_id: ctx.business.id,
      document_id: documentId,
      channel: 'email',
      recipient,
      provider: 'resend',
      status: 'queued',
    })
    .select('id')
    .single()

  const fail = async (message: string): Promise<SendResult> => {
    if (send) {
      await supabase
        .from('document_sends')
        .update({ status: 'failed', error: message, attempts: 1 })
        .eq('id', send.id)
    }
    return { ok: false, error: message }
  }

  const { data: doc } = await supabase
    .from('documents')
    .select('*, document_lines(*), document_payments(*)')
    .eq('id', documentId)
    .neq('status', 'draft')
    .maybeSingle()

  if (!doc) return fail('המסמך לא נמצא')

  const share = await getShareInfo(documentId)
  if (!share) return fail('יצירת הקישור נכשלה')

  const printable: PrintableDocument = {
    doc_type: doc.doc_type,
    display_number: doc.display_number,
    issue_date: doc.issue_date,
    currency: doc.currency,
    subtotal: Number(doc.subtotal),
    discount_amount: Number(doc.discount_amount),
    vat_amount: Number(doc.vat_amount),
    total: Number(doc.total),
    notes: doc.notes,
    cancelled_at: doc.cancelled_at,
    business: doc.business_snapshot,
    customer: doc.customer_snapshot,
    lines: [...doc.document_lines]
      .sort((a: any, b: any) => a.line_no - b.line_no)
      .map((l: any) => ({
        description: l.description,
        quantity: Number(l.quantity),
        unit_price: Number(l.unit_price),
        discount_pct: Number(l.discount_pct),
        vat_rate: Number(l.vat_rate),
        line_total: Number(l.line_total),
      })),
    payments: doc.document_payments.map((p: any) => ({
      method: p.method,
      amount: Number(p.amount),
      paid_at: p.paid_at,
    })),
  }

  let pdfBase64: string
  try {
    pdfBase64 = (await renderDocumentPdf(printable)).toString('base64')
  } catch (err) {
    return fail(`הפקת ה-PDF נכשלה: ${(err as Error).message}`)
  }

  const label = DOC_TYPE_LABEL[doc.doc_type as keyof typeof DOC_TYPE_LABEL]

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [recipient],
      subject: `${label} ${doc.display_number} מ${ctx.business.name}`,
      html: `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px;color:#0f172a">
        <p>שלום,</p>
        <p>מצורפת ${label} <strong>${doc.display_number}</strong> מ${ctx.business.name}.</p>
        <p><a href="${share.url}">צפייה במסמך</a></p>
        <p style="color:#64748b;font-size:13px">${ctx.business.name}</p>
      </div>`,
      attachments: [
        { filename: `${doc.display_number}.pdf`, content: pdfBase64 },
      ],
    }),
  })

  if (!response.ok) {
    const body = await response.text()
    console.error('[resend]', response.status, body)
    return fail('שליחת המייל נכשלה. בדוק את כתובת הנמען ואת הגדרות השולח.')
  }

  const result = (await response.json()) as { id?: string }

  if (send) {
    await supabase
      .from('document_sends')
      .update({
        status: 'sent',
        sent_at: new Date().toISOString(),
        provider_id: result.id ?? null,
        attempts: 1,
      })
      .eq('id', send.id)
  }

  revalidatePath(`/documents/${documentId}`)
  return { ok: true }
}

/**
 * רישום שליחה בוואטסאפ.
 *
 * השליחה עצמה קורית באפליקציית וואטסאפ של המשתמש, ולכן אי אפשר
 * לדעת אם ההודעה אכן נשלחה. נרשם 'sent' כתיעוד שהמשתמש יזם שליחה,
 * ולא 'delivered' שאותו רק ה-API של Meta יכול לאשר.
 */
export async function logWhatsappSend(
  documentId: string,
  phone: string
): Promise<SendResult> {
  const ctx = await getActiveBusiness()
  if (!ctx) return { ok: false, error: 'לא נמצא עסק פעיל' }

  const supabase = await createClient()
  const { error } = await supabase.from('document_sends').insert({
    business_id: ctx.business.id,
    document_id: documentId,
    channel: 'whatsapp',
    recipient: phone,
    provider: 'wa.me',
    status: 'sent',
    sent_at: new Date().toISOString(),
    attempts: 1,
  })

  if (error) return { ok: false, error: error.message }

  revalidatePath(`/documents/${documentId}`)
  return { ok: true }
}
