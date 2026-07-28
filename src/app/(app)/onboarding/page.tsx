import { redirect } from 'next/navigation'
import { OnboardingForm } from '@/components/OnboardingForm'
import { getActiveBusiness } from '@/lib/supabase/server'

export const metadata = { title: 'הקמת עסק' }

export default async function OnboardingPage() {
  // למי שכבר יש עסק אין מה לעשות כאן
  const ctx = await getActiveBusiness()
  if (ctx) redirect('/documents/new')

  return (
    <main id="main" className="mx-auto max-w-lg px-4 py-10">
      <h1 className="text-2xl font-semibold">פרטי העסק</h1>
      <p className="mt-1 text-slate-600">
        הפרטים האלה יופיעו על כל מסמך שתפיק. אפשר לשנות אותם בהמשך.
      </p>
      <div className="card mt-6 p-6">
        <OnboardingForm />
      </div>
    </main>
  )
}
