import { AuthForm } from '@/components/AuthForm'

export const metadata = { title: 'הרשמה' }

export default function SignupPage() {
  return (
    <>
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-semibold">יצירת חשבון</h1>
        <p className="mt-1 text-slate-600">חינם, ובלי כרטיס אשראי</p>
      </div>
      <div className="card p-6">
        <AuthForm mode="signup" />
      </div>
    </>
  )
}
