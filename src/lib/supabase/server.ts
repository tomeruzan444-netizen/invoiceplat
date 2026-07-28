import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'

/** לקוח לשימוש ב-Server Components ו-Server Actions. כפוף ל-RLS. */
export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (
          list: { name: string; value: string; options: CookieOptions }[]
        ) => {
          try {
            list.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // קריאה מ-Server Component: ה-middleware מרענן את הסשן
          }
        },
      },
    }
  )
}

/** העסק הפעיל של המשתמש. כרגע הראשון; יוחלף בבורר עסק. */
export async function getActiveBusiness() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data } = await supabase
    .from('business_members')
    .select('role, businesses(*)')
    .eq('user_id', user.id)
    .limit(1)
    .maybeSingle()

  if (!data?.businesses) return null
  return { business: data.businesses as any, role: data.role as string, user }
}
