import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { readSupabaseEnv } from './env'

/**
 * מסלולים שנגישים בלי התחברות.
 * '/d/' ו-'/api/public/' הם מה שהלקוח פותח מהוואטסאפ — הם מוגנים
 * בטוקן ולא בסשן, ולכן חייבים לעבור את ה-middleware.
 */
const PUBLIC_PREFIXES = ['/login', '/signup', '/auth', '/d/', '/api/public/']

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })

  // הגדרה חסרה לא מפילה את כל האתר: מוותרים על רענון הסשן,
  // והעמוד עצמו יציג שגיאה מובנת במקום 500 של הפלטפורמה.
  const env = readSupabaseEnv()
  if (!env) return response

  const supabase = createServerClient(
    env.url,
    env.anonKey,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list: { name: string; value: string; options: CookieOptions }[]) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          list.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // getUser מאמת את הטוקן מול השרת. getSession קורא מהעוגייה בלבד
  // וניתן לזיוף, ולכן אינו מתאים להחלטת הרשאה.
  const { data: { user } } = await supabase.auth.getUser()

  const path = request.nextUrl.pathname
  const isPublic = PUBLIC_PREFIXES.some((p) => path.startsWith(p))

  if (!user && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    // חזרה לעמוד המבוקש אחרי ההתחברות
    if (path !== '/') url.searchParams.set('next', path)
    return NextResponse.redirect(url)
  }

  if (user && (path === '/login' || path === '/signup')) {
    const url = request.nextUrl.clone()
    url.pathname = '/documents/new'
    url.search = ''
    return NextResponse.redirect(url)
  }

  return response
}
