import { redirect } from 'next/navigation'
import { getActiveBusiness } from '@/lib/supabase/server'

// ה-middleware כבר חסם משתמשים לא מחוברים. כאן רק מפצלים
// בין מי שכבר הקים עסק למי שעדיין לא.
export default async function Home() {
  const ctx = await getActiveBusiness()
  redirect(ctx ? '/documents/new' : '/onboarding')
}
