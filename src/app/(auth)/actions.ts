'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'

const Credentials = z.object({
  email: z.string().trim().toLowerCase().email('כתובת אימייל לא תקינה'),
  password: z.string().min(8, 'הסיסמה חייבת להכיל לפחות 8 תווים'),
})

export type AuthState = { error: string | null }

/** יעדים מותרים אחרי התחברות */
const ROUTES = {
  '/documents': '/documents',
  '/documents/new': '/documents/new',
  '/onboarding': '/onboarding',
} as const

/**
 * ההפניה שאחרי ההתחברות מגיעה מפרמטר בכתובת, כלומר מהמשתמש.
 * בדיקת startsWith('/') לבדה אינה מספיקה: '//evil.com' עוברת אותה
 * ומפנה לאתר חיצוני. לכן רשימה סגורה בלבד.
 */
function safeNext(raw: FormDataEntryValue | null) {
  const value = String(raw ?? '')
  return value in ROUTES ? ROUTES[value as keyof typeof ROUTES] : '/documents/new'
}

/**
 * הודעות שגיאה מכוונות.
 *
 * ב-login לא מפרידים בין "אימייל לא קיים" ל"סיסמה שגויה" — הפרדה כזו
 * מאפשרת למפות אילו כתובות רשומות במערכת.
 */
export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = Credentials.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  })
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message }
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword(parsed.data)

  if (error) {
    if (error.message.includes('Email not confirmed')) {
      return { error: 'האימייל טרם אומת. בדוק את תיבת הדואר שלך.' }
    }
    return { error: 'אימייל או סיסמה שגויים' }
  }

  revalidatePath('/', 'layout')
  redirect(safeNext(formData.get('next')))
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = Credentials.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  })
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message }
  }

  if (formData.get('password') !== formData.get('password_confirm')) {
    return { error: 'הסיסמאות אינן תואמות' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signUp(parsed.data)

  if (error) {
    if (error.message.includes('already registered')) {
      return { error: 'כתובת האימייל כבר רשומה. נסה להתחבר.' }
    }
    return { error: error.message }
  }

  // אם אימות אימייל מופעל בפרויקט, אין סשן עד שהמשתמש מאשר.
  if (!data.session) {
    return { error: 'נשלח אליך מייל אימות. אשר אותו ואז התחבר.' }
  }

  revalidatePath('/', 'layout')
  redirect('/onboarding')
}

export async function signOut() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  revalidatePath('/', 'layout')
  redirect('/login')
}
