import { AuthForm } from '@/components/AuthForm'

export const metadata = { title: 'התחברות' }

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>
}) {
  const { next } = await searchParams

  return (
    <>
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-semibold">התחברות</h1>
        <p className="mt-1 text-slate-600">הפקת קבלות בשניות</p>
      </div>
      <div className="card p-6">
        <AuthForm mode="login" next={next} />
      </div>
    </>
  )
}
