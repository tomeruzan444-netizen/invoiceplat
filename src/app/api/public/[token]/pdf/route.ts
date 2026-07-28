import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { renderDocumentPdf } from '@/lib/pdf/render'
import type { PrintableDocument } from '@/lib/pdf/template'

export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * הורדת ה-PDF דרך הטוקן הציבורי — זה מה שהלקוח לוחץ עליו
 * אחרי שקיבל את הקישור בוואטסאפ. אין כאן התחברות.
 *
 * get_public_document מאמת את הטוקן ומחזיר רק את שדות המסמך
 * שמופיעים ממילא על הקבלה המודפסת.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params

  const supabase = await createClient()
  const { data } = await supabase.rpc('get_public_document', { p_token: token })

  if (!data) {
    return NextResponse.json({ error: 'הקישור אינו תקף' }, { status: 404 })
  }

  const doc = data as PrintableDocument
  const pdf = await renderDocumentPdf(doc)

  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition':
        `attachment; filename="document-${doc.display_number}.pdf"; ` +
        `filename*=UTF-8''${encodeURIComponent(doc.display_number + '.pdf')}`,
      'Cache-Control': 'private, max-age=3600',
    },
  })
}
