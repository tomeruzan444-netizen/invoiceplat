import Link from 'next/link'
import { redirect } from 'next/navigation'
import { signOut } from '@/app/(auth)/actions'
import { createClient, getActiveBusiness } from '@/lib/supabase/server'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const ctx = await getActiveBusiness()

  return (
    <div className="min-h-dvh">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-3">
          <Link href="/documents/new" className="font-semibold">
            {ctx?.business.name ?? 'קבלות'}
          </Link>

          {ctx && (
            <nav className="flex gap-1 text-sm">
              <Link href="/documents/new" className="rounded px-3 py-1.5 hover:bg-slate-100">
                מסמך חדש
              </Link>
              <Link href="/documents" className="rounded px-3 py-1.5 hover:bg-slate-100">
                מסמכים
              </Link>
            </nav>
          )}

          <form action={signOut} className="mr-auto">
            <button
              type="submit"
              className="rounded px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
            >
              יציאה
            </button>
          </form>
        </div>
      </header>

      {children}
    </div>
  )
}
