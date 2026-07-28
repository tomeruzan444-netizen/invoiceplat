import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createClient, getActiveBusiness } from '@/lib/supabase/server'
import { SendPanel } from '@/components/SendPanel'
import { getShareInfo } from './send-actions'
import { formatDate, formatMoney } from '@/lib/calc'
import {
  DOC_TYPE_LABEL,
  PAYMENT_LABEL,
  type Document,
  type DocumentLine,
  type DocumentPayment,
} from '@/lib/types'

export const metadata = { title: 'מסמך' }

export default async function DocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ issued?: string }>
}) {
  const { id } = await params
  const { issued } = await searchParams

  const ctx = await getActiveBusiness()
  if (!ctx) redirect('/onboarding')

  const supabase = await createClient()

  // RLS מסנן ממילא לפי העסק; לקוח מעסק אחר יקבל not found.
  const { data } = await supabase
    .from('documents')
    .select('*, document_lines(*), document_payments(*)')
    .eq('id', id)
    .maybeSingle()

  if (!data) notFound()

  const doc = data as Document & {
    document_lines: DocumentLine[]
    document_payments: DocumentPayment[]
  }
  const lines = [...doc.document_lines].sort((a, b) => a.line_no - b.line_no)
  const customerName = doc.customer_snapshot?.name ?? 'ללא לקוח'

  // מסמך מבוטל לא נשלח ללקוח
  const share = doc.cancelled_at ? null : await getShareInfo(doc.id)

  return (
    <main id="main" className="mx-auto max-w-2xl px-4 py-6">
      {issued && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-green-200 bg-green-50 p-4 text-green-900"
        >
          <div className="font-medium">המסמך הופק</div>
          <div className="text-sm">אפשר לשלוח אותו ללקוח מטה.</div>
        </div>
      )}

      {share && (
        <SendPanel
          documentId={doc.id}
          share={share}
          pdfUrl={`/api/documents/${doc.id}/pdf`}
        />
      )}

      <div className="card p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold">
              {DOC_TYPE_LABEL[doc.doc_type]}{' '}
              <span className="num text-slate-500">{doc.display_number}</span>
            </h1>
            <p className="num mt-1 text-slate-600">{formatDate(doc.issue_date)}</p>
          </div>
          {doc.cancelled_at && (
            <span className="rounded-full bg-red-100 px-3 py-1 text-sm font-medium text-red-800">
              בוטל
            </span>
          )}
        </div>

        <div className="mt-6 border-t border-slate-100 pt-4">
          <div className="text-sm text-slate-500">לכבוד</div>
          <div className="font-medium">{customerName}</div>
          {doc.customer_snapshot?.tax_id && (
            <div className="num text-sm text-slate-500">
              ח.פ {doc.customer_snapshot.tax_id}
            </div>
          )}
        </div>

        <table className="mt-6 w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-right text-slate-500">
              <th className="pb-2 font-medium">תיאור</th>
              <th className="pb-2 font-medium">כמות</th>
              <th className="pb-2 text-left font-medium">סכום</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((line) => (
              <tr key={line.id}>
                <td className="py-2">{line.description}</td>
                <td className="num py-2">{line.quantity}</td>
                <td className="num py-2 text-left">
                  {formatMoney(line.line_total, doc.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="mt-4 space-y-1 border-t border-slate-200 pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-600">לפני מע״מ</dt>
            <dd className="num">{formatMoney(doc.subtotal, doc.currency)}</dd>
          </div>
          {doc.discount_amount > 0 && (
            <div className="flex justify-between">
              <dt className="text-slate-600">הנחה</dt>
              <dd className="num">−{formatMoney(doc.discount_amount, doc.currency)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-slate-600">מע״מ</dt>
            <dd className="num">{formatMoney(doc.vat_amount, doc.currency)}</dd>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
            <dt>סה״כ</dt>
            <dd className="num">{formatMoney(doc.total, doc.currency)}</dd>
          </div>
        </dl>

        {doc.document_payments.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-4 text-sm">
            <div className="mb-1 text-slate-500">אמצעי תשלום</div>
            {doc.document_payments.map((p) => (
              <div key={p.id} className="flex justify-between">
                <span>{PAYMENT_LABEL[p.method]}</span>
                <span className="num">{formatMoney(p.amount, doc.currency)}</span>
              </div>
            ))}
          </div>
        )}

        {doc.notes && (
          <p className="mt-4 border-t border-slate-100 pt-4 text-sm text-slate-600">
            {doc.notes}
          </p>
        )}
      </div>

      <div className="mt-4 flex gap-2">
        <Link href="/documents/new" className="btn-primary">
          מסמך נוסף
        </Link>
        <Link href="/documents" className="btn-ghost">
          לרשימה
        </Link>
      </div>
    </main>
  )
}
