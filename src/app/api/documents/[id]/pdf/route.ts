import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { renderDocumentPdf } from '@/lib/pdf/render'
import type { PrintableDocument } from '@/lib/pdf/template'
import { DOC_TYPE_LABEL } from '@/lib/types'

// puppeteer דורש Node, לא edge runtime
export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * מחזיר את ה-PDF של המסמך.
 *
 * הקובץ נשמר ב-Storage בהפקה הראשונה ומוגש משם בפעמים הבאות —
 * הרינדור עולה כמה שניות, והמסמך ממילא אינו משתנה.
 * ?download=1 מכריח הורדה במקום תצוגה בדפדפן.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const url = new URL(request.url)
  const forceDownload = url.searchParams.get('download') === '1'

  const supabase = await createClient()

  // RLS מסנן: מסמך של עסק אחר פשוט לא יימצא
  const { data: doc } = await supabase
    .from('documents')
    .select('*, document_lines(*), document_payments(*)')
    .eq('id', id)
    .neq('status', 'draft')
    .maybeSingle()

  if (!doc) {
    return NextResponse.json({ error: 'המסמך לא נמצא' }, { status: 404 })
  }

  const storagePath = `${doc.business_id}/${doc.id}.pdf`

  const cached = await supabase.storage.from('documents').download(storagePath)
  let pdf: Buffer

  if (cached.data) {
    pdf = Buffer.from(await cached.data.arrayBuffer())
  } else {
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

    pdf = await renderDocumentPdf(printable)

    const { error: uploadError } = await supabase.storage
      .from('documents')
      .upload(storagePath, pdf, { contentType: 'application/pdf', upsert: true })

    // כשל בהעלאה אינו סיבה לא להחזיר את המסמך — רק נרנדר שוב בפעם הבאה
    if (uploadError) {
      console.error('[pdf] העלאה נכשלה:', uploadError.message)
    } else {
      await supabase
        .from('documents')
        .update({ pdf_url: storagePath })
        .eq('id', doc.id)
    }
  }

  const filename = `${DOC_TYPE_LABEL[doc.doc_type as keyof typeof DOC_TYPE_LABEL]}-${doc.display_number}.pdf`

  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      // שם קובץ בעברית מחייב RFC 5987; ה-fallback הוא לדפדפנים ישנים
      'Content-Disposition':
        `${forceDownload ? 'attachment' : 'inline'}; ` +
        `filename="document-${doc.display_number}.pdf"; ` +
        `filename*=UTF-8''${encodeURIComponent(filename)}`,
      'Cache-Control': 'private, max-age=3600',
    },
  })
}
