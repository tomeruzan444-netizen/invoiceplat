// חיבור ל-Postgres של Supabase. משותף לסקריפטי המיגרציה והבדיקות.
import { config } from 'dotenv'
import pg from 'pg'

// Next.js קורא .env.local אוטומטית; סקריפט עצמאי צריך לטעון אותו במפורש.
config({ path: '.env.local' })

const ref = process.env.SUPABASE_PROJECT_REF
const password = process.env.SUPABASE_DB_PASSWORD

if (!ref || !password) {
  console.error('חסרים SUPABASE_PROJECT_REF או SUPABASE_DB_PASSWORD ב-.env.local')
  process.exit(1)
}

// חיבור ישיר (db.<ref>.supabase.co) הוא IPv6-בלבד בתוכנית החינם,
// ולכן עוברים דרך ה-session pooler שזמין ב-IPv4.
const HOSTS = [
  'aws-1-eu-central-1.pooler.supabase.com',
  'aws-0-eu-central-1.pooler.supabase.com',
  `db.${ref}.supabase.co`,
]

export async function connect() {
  let lastError
  for (const host of HOSTS) {
    const isPooler = host.includes('pooler')
    const client = new pg.Client({
      host,
      port: 5432,
      user: isPooler ? `postgres.${ref}` : 'postgres',
      password,
      database: 'postgres',
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
    })
    try {
      await client.connect()
      console.log(`מחובר דרך ${host}`)
      return client
    } catch (err) {
      lastError = err
      await client.end().catch(() => {})
    }
  }
  throw lastError
}
