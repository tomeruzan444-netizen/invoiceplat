'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient, getActiveBusiness } from '@/lib/supabase/server'

const LineSchema = z.object({
  item_id: z.string().uuid().nullable(),
  description: z.string().trim().min(1, 'חובה תיאור לכל שורה'),
  quantity: z.number().positive('הכמות חייבת להיות גדולה מאפס'),
  unit_price: z.number().min(0),
  discount_pct: z.number().min(0).max(100),
  vat_rate: z.number().min(0).max(100),
})

const PaymentSchema = z.object({
  method: z.enum(['cash', 'check', 'bank_transfer', 'credit_card', 'bit', 'paybox', 'other']),
  amount: z.number().positive(),
  paid_at: z.string(),
  details: z.record(z.string()).default({}),
})

const DocumentSchema = z.object({
  doc_type: z.enum(['receipt', 'tax_invoice', 'tax_invoice_receipt', 'credit_note', 'proforma']),
  customer_id: z.string().uuid().nullable(),
  // לקוח חדש שנוצר תוך כדי ההפקה — בלי לעזוב את המסך
  new_customer: z.object({
    name: z.string().trim().min(1),
    phone: z.string().nullable(),
    email: z.string().email().nullable().or(z.literal('')),
    tax_id: z.string().nullable(),
  }).nullable(),
  issue_date: z.string(),
  discount_amount: z.number().min(0).default(0),
  notes: z.string().nullable(),
  lines: z.array(LineSchema).min(1, 'חובה לפחות שורה אחת'),
  payments: z.array(PaymentSchema).default([]),
})

export type DocumentInput = z.infer<typeof DocumentSchema>

export type IssueResult =
  | { ok: true; documentId: string; displayNumber: string; total: number }
  | { ok: false; error: string }

/**
 * יוצר טיוטה ומפיק אותה בקריאה אחת.
 *
 * הסכומים לא נשלחים מהדפדפן — issue_document ב-DB מחשב אותם מהשורות
 * ומקצה את המספר העוקב. מכאן שגם קלט זדוני לא יכול לייצר קבלה
 * עם סכום שגוי או מספר כפול.
 */
export async function createAndIssueDocument(input: unknown): Promise<IssueResult> {
  const parsed = DocumentSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'קלט לא תקין' }
  }
  const data = parsed.data

  const ctx = await getActiveBusiness()
  if (!ctx) return { ok: false, error: 'לא נמצא עסק פעיל' }

  const supabase = await createClient()
  const businessId = ctx.business.id

  let customerId = data.customer_id

  if (!customerId && data.new_customer) {
    const { data: created, error } = await supabase
      .from('customers')
      .insert({
        business_id: businessId,
        name: data.new_customer.name,
        phone: data.new_customer.phone,
        email: data.new_customer.email || null,
        tax_id: data.new_customer.tax_id,
      })
      .select('id')
      .single()

    if (error) return { ok: false, error: `יצירת הלקוח נכשלה: ${error.message}` }
    customerId = created.id
  }

  const { data: draft, error: draftError } = await supabase
    .from('documents')
    .insert({
      business_id: businessId,
      doc_type: data.doc_type,
      status: 'draft',
      customer_id: customerId,
      issue_date: data.issue_date,
      discount_amount: data.discount_amount,
      notes: data.notes,
      created_by: ctx.user.id,
    })
    .select('id')
    .single()

  if (draftError) return { ok: false, error: `יצירת הטיוטה נכשלה: ${draftError.message}` }

  // מכאן והלאה: כל כשל מחייב ניקוי הטיוטה, אחרת יצטברו טיוטות יתומות.
  const cleanup = async (message: string): Promise<IssueResult> => {
    await supabase.from('documents').delete().eq('id', draft.id)
    return { ok: false, error: message }
  }

  const { error: linesError } = await supabase.from('document_lines').insert(
    data.lines.map((line, i) => ({ document_id: draft.id, line_no: i + 1, ...line }))
  )
  if (linesError) return cleanup(`שמירת השורות נכשלה: ${linesError.message}`)

  if (data.payments.length > 0) {
    const { error: payError } = await supabase.from('document_payments').insert(
      data.payments.map((p) => ({ document_id: draft.id, ...p }))
    )
    if (payError) return cleanup(`שמירת התשלומים נכשלה: ${payError.message}`)
  }

  const { data: issued, error: issueError } = await supabase
    .rpc('issue_document', { p_document_id: draft.id })
    .single<{ id: string; display_number: string; total: number }>()

  if (issueError) return cleanup(issueError.message)

  revalidatePath('/documents')
  revalidatePath('/dashboard')

  return {
    ok: true,
    documentId: issued.id,
    displayNumber: issued.display_number,
    total: issued.total,
  }
}
