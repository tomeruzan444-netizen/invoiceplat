import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { renderDocumentHtml, type PrintableDocument } from '@/lib/pdf/template'

export const metadata = { title: 'מסמך' }

/**
 * צפייה במסמך ללא התחברות — זה מה שהלקוח פותח מהוואטסאפ.
 *
 * אותה תבנית שמייצרת את ה-PDF מרונדרת כאן כ-HTML, כדי שמה שהלקוח
 * רואה במסך ומה שהוא מוריד כקובץ יהיו זהים לחלוטין.
 */
export default async function PublicDocumentPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params

  const supabase = await createClient()
  const { data } = await supabase.rpc('get_public_document', { p_token: token })

  if (!data) notFound()

  const doc = data as PrintableDocument & { id: string }
  const html = renderDocumentHtml(doc)

  return (
    <main id="main" className="mx-auto max-w-3xl px-3 py-4">
      <div className="mb-3">
        <a href={`/api/public/${token}/pdf`} className="btn-primary" download>
          הורדת PDF
        </a>
      </div>

      <div className="card overflow-hidden">
        {/* התבנית היא מסמך HTML שלם עם עיצוב הדפסה משלו, ולכן
            היא מבודדת ב-iframe ולא מוזרקת לתוך העמוד */}
        <iframe
          title="תצוגת המסמך"
          srcDoc={html}
          className="h-[80vh] w-full border-0"
        />
      </div>
    </main>
  )
}
