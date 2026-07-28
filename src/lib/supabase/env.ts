/**
 * קריאת הגדרות Supabase.
 *
 * בלי הבדיקה הזו, משתנה חסר מגיע כ-undefined אל createServerClient
 * והוא זורק בתוך ה-middleware. Vercel מציג אז 500 עם
 * MIDDLEWARE_INVOCATION_FAILED בלבד — הודעה שאינה מרמזת על הסיבה,
 * וכל האתר נופל יחד איתה.
 */
export interface SupabaseEnv {
  url: string
  anonKey: string
}

export function readSupabaseEnv(): SupabaseEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!url || !anonKey) {
    const missing = [
      !url && 'NEXT_PUBLIC_SUPABASE_URL',
      !anonKey && 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    ].filter(Boolean)

    console.error(
      `[supabase] חסרים משתני סביבה: ${missing.join(', ')}. ` +
        'בפריסה יש להגדיר אותם ב-Project Settings → Environment Variables, ' +
        'ולפרוס מחדש — משתנה שנוסף אינו חל על פריסה קיימת.'
    )
    return null
  }

  return { url, anonKey }
}

/** לשימוש בהקשרים שאין בהם דרך להמשיך בלי חיבור */
export function requireSupabaseEnv(): SupabaseEnv {
  const env = readSupabaseEnv()
  if (!env) {
    throw new Error(
      'החיבור ל-Supabase אינו מוגדר. ראה DEPLOY.md.'
    )
  }
  return env
}
