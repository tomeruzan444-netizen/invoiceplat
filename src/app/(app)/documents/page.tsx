import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient, getActiveBusiness } from '@/lib/supabase/server'
import { formatDate, formatMoney } from '@/lib/calc'
import { DOC_TYPE_LABEL, type Document } from '@/lib/types'

export const metadata = { title: 'מסמכים' }

export default async function DocumentsPage() {
  const ctx = await getActiveBusiness()
  if (!ctx) redirect('/onboarding')

  const supabase = await createClient()
  const { data } = await supabase
    .from('documents')
    .select('*, customers(name)')
    .eq('business_id', ctx.business.id)
    .eq('status', 'issued')
    .order('issue_date', { ascending: false })
    .order('number', { ascending: false })
    .limit(50)

  const documents = (data ?? []) as (Document & { customers: { name: string } | null })[]

  return (
    <main id="main" className="mx-auto max-w-5xl px-4 py-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold">מסמכים</h1>
        <Link href="/documents/new" className="btn-primary">
          מסמך חדש
        </Link>
      </div>

      {documents.length === 0 ? (
        <div className="card p-10 text-center">
          <p className="text-slate-600">עדיין לא הפקת מסמכים.</p>
          <Link href="/documents/new" className="btn-primary mt-4">
            הפק את הראשון
          </Link>
        </div>
      ) : (
        <div className="card divide-y divide-slate-100">
          {documents.map((doc) => (
            <Link
              key={doc.id}
              href={`/documents/${doc.id}`}
              className="flex items-center gap-4 p-4 hover:bg-slate-50"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">
                  {doc.customers?.name ??
                    doc.customer_snapshot?.name ??
                    'ללא לקוח'}
                </div>
                <div className="text-sm text-slate-500">
                  {DOC_TYPE_LABEL[doc.doc_type]}
                  {' · '}
                  <span className="num">{doc.display_number}</span>
                  {' · '}
                  <span className="num">{formatDate(doc.issue_date)}</span>
                </div>
              </div>

              <div className="shrink-0 text-left">
                <div className="num font-medium">
                  {formatMoney(doc.total, doc.currency)}
                </div>
                {doc.cancelled_at && (
                  <div className="text-sm text-red-600">בוטל</div>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  )
}
