# פריסה ל-Vercel

## 1. חיבור הפרויקט

1. [vercel.com](https://vercel.com) → **Continue with GitHub**
2. **Add New** → **Project**
3. בחר `invoiceplat` → **Import**
4. Vercel מזהה Next.js לבד — אל תשנה את הגדרות הבנייה

## 2. משתני סביבה

לפני **Deploy**, פתח **Environment Variables** והוסף:

| שם | ערך | חובה |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://jionccrfsphxuqxjyxjk.supabase.co` | ✅ |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | מתוך `.env.local` | ✅ |
| `NEXT_PUBLIC_SITE_URL` | `https://<שם-הפרויקט>.vercel.app` | ✅ |
| `RESEND_API_KEY` | `re_...` | לשליחת מייל |
| `MAIL_FROM` | `onboarding@resend.dev` | לשליחת מייל |

**אל תוסיף** את `SUPABASE_DB_PASSWORD` ואת `SUPABASE_ACCESS_TOKEN` —
הם משמשים סקריפטים מקומיים בלבד, ואין להם מה לחפש בפרודקשן.

`NEXT_PUBLIC_SITE_URL` נדרש כדי שהקישור שנשלח בוואטסאפ יצביע על
הכתובת הציבורית. בלעדיו הוא ייבנה כ-`localhost` ולא ייפתח אצל אף
אחד. את הכתובת המדויקת מקבלים רק אחרי הפריסה הראשונה — פורסים,
מעדכנים את המשתנה, ופורסים שוב.

## 3. אחרי הפריסה

**Supabase → Authentication → URL Configuration:**
- **Site URL:** הכתובת מ-Vercel
- **Redirect URLs:** הוסף `https://<הכתובת>/**`

בלי זה ההתחברות תפנה חזרה ל-localhost.

## 4. בדיקה

1. הירשם בכתובת החדשה
2. הפק קבלה
3. **שלח לעצמך בוואטסאפ** ופתח בטלפון — זו הבדיקה האמיתית
4. ודא שהעברית ב-PDF תקינה (הפונט ב-`public/fonts/hebrew.ttf`)

## מגבלות ידועות

**זמן ריצה.** הפקת PDF מפעילה Chrome ולוקחת כמה שניות. הפונקציות
מוגדרות ל-60 שניות, שזה מעבר למספיק, אבל בתוכנית החינם יש תקרת
זיכרון שעלולה להיתקל. הקובץ נשמר ב-Storage אחרי הפעם הראשונה,
כך שהעלות משולמת פעם אחת למסמך.

**גיבוי.** תוכנית החינם של Supabase שומרת 7 ימים אחורה. החוק דורש
7 שנים — לפני שלקוח אמיתי מקבל קבלה יש לשדרג ל-Pro.

**אימות אימייל כבוי.** כרגע כל אחד יכול להירשם עם כל כתובת. לפני
פתיחה לציבור יש להגדיר SMTP (אותו Resend) ולהחזיר את האימות.
