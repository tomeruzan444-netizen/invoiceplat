// מוחק את נתוני הבדיקה שנוצרו ב-verify-pdf.mjs.
// דורש חיבור ישיר: המסמכים נעולים מפני מחיקה דרך האפליקציה.
import { readFile, unlink } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { connect } from './db.mjs'

const file = new URL('./.last-test.json', import.meta.url)
if (!existsSync(file)) {
  console.log('אין נתוני בדיקה למחיקה.')
  process.exit(0)
}

const { email, businessId } = JSON.parse(await readFile(file, 'utf8'))
const client = await connect()

const GUARDS = [
  ['documents', 't_documents_no_delete'],
  ['document_lines', 't_lines_locked'],
  ['document_payments', 't_payments_locked'],
]

for (const [t, g] of GUARDS) await client.query(`alter table ${t} disable trigger ${g}`)
try {
  // העסק לפני המשתמש: documents.issued_by חוסם מחיקת משתמש שהפיק
  await client.query('delete from businesses where id = $1', [businessId])
  await client.query('delete from auth.users where email = $1', [email])
} finally {
  for (const [t, g] of GUARDS) await client.query(`alter table ${t} enable trigger ${g}`)
}

const { rows: [b] } = await client.query('select count(*)::int n from businesses')
const { rows: [u] } = await client.query('select count(*)::int n from auth.users')
console.log(`נותרו: ${b.n} עסקים, ${u.n} משתמשים`)

await client.end()
await unlink(file)
