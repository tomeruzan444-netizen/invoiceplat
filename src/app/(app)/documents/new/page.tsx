import { redirect } from 'next/navigation'
import { DocumentForm } from '@/components/DocumentForm'
import { createClient, getActiveBusiness } from '@/lib/supabase/server'
import type { Customer, Item } from '@/lib/types'

export const metadata = { title: 'מסמך חדש' }

export default async function NewDocumentPage() {
  // ה-middleware כבר וידא שיש משתמש מחובר. היעדר עסק פירושו
  // שההרשמה הושלמה אבל ההקמה לא.
  const ctx = await getActiveBusiness()
  if (!ctx) redirect('/onboarding')

  const supabase = await createClient()

  // הלקוחות והפריטים נטענים מראש כדי שה-autocomplete יגיב מיידית
  // בלי round-trip לשרת על כל הקלדה.
  const [{ data: customers }, { data: items }] = await Promise.all([
    supabase
      .from('customers')
      .select('*')
      .eq('business_id', ctx.business.id)
      .is('archived_at', null)
      .order('name'),
    supabase
      .from('items')
      .select('*')
      .eq('business_id', ctx.business.id)
      .is('archived_at', null)
      .order('name'),
  ])

  return (
    <main id="main" className="px-4 py-6">
      <h1 className="mx-auto mb-4 max-w-3xl text-xl font-semibold">מסמך חדש</h1>
      <DocumentForm
        business={ctx.business}
        customers={(customers ?? []) as Customer[]}
        items={(items ?? []) as Item[]}
      />
    </main>
  )
}
