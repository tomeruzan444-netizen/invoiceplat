'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { useFormStatus } from 'react-dom'
import { signIn, signUp, type AuthState } from '@/app/(auth)/actions'

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className="btn-primary w-full py-3">
      {pending ? 'רגע…' : label}
    </button>
  )
}

export function AuthForm({ mode, next }: { mode: 'login' | 'signup'; next?: string }) {
  const isLogin = mode === 'login'
  const [state, action] = useActionState<AuthState, FormData>(
    isLogin ? signIn : signUp,
    { error: null }
  )

  return (
    <form action={action} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}

      <div>
        <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-700">
          אימייל
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          autoFocus
          dir="ltr"
          className="field text-left"
          placeholder="you@example.com"
        />
      </div>

      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-700">
          סיסמה
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete={isLogin ? 'current-password' : 'new-password'}
          dir="ltr"
          className="field text-left"
        />
        {!isLogin && (
          <p className="mt-1 text-xs text-slate-500">לפחות 8 תווים</p>
        )}
      </div>

      {!isLogin && (
        <div>
          <label
            htmlFor="password_confirm"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            אימות סיסמה
          </label>
          <input
            id="password_confirm"
            name="password_confirm"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            dir="ltr"
            className="field text-left"
          />
        </div>
      )}

      {state.error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {state.error}
        </div>
      )}

      <SubmitButton label={isLogin ? 'התחבר' : 'צור חשבון'} />

      <p className="text-center text-sm text-slate-600">
        {isLogin ? (
          <>
            אין לך חשבון?{' '}
            <Link href="/signup" className="font-medium text-brand-700 hover:underline">
              הרשמה
            </Link>
          </>
        ) : (
          <>
            כבר יש לך חשבון?{' '}
            <Link href="/login" className="font-medium text-brand-700 hover:underline">
              התחברות
            </Link>
          </>
        )}
      </p>
    </form>
  )
}
