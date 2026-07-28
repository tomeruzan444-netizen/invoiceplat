// בדיקת זרימת המשתמש מקצה לקצה מול Supabase האמיתי,
// דרך ה-anon key — בדיוק כמו שהדפדפן עובד, כלומר תחת RLS מלא.
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import WebSocket from 'ws'
import { connect } from './db.mjs'

// supabase-js מאתחל realtime ודורש WebSocket גלובלי, שקיים בדפדפן
// וב-Node 22+ אבל לא ב-Node 20. משפיע על סקריפטים בלבד.
globalThis.WebSocket ??= WebSocket

config({ path: '.env.local' })

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

let pass = 0
let fail = 0

async function check(name, fn) {
  try {
    await fn()
    console.log(`  ✓ ${name}`)
    pass++
  } catch (err) {
    console.log(`  ✗ ${name}\n     ${err.message}`)
    fail++
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}

const stamp = process.argv[2] ?? String(Math.floor(Date.now() / 1000))
const userA = { email: `test-a-${stamp}@invoiceplat.dev`, password: 'Test12345!x' }
const userB = { email: `test-b-${stamp}@invoiceplat.dev`, password: 'Test12345!x' }

/** לקוח נפרד לכל משתמש, כדי שהסשנים לא ידרסו זה את זה */
function anon() {
  return createClient(URL, ANON, { auth: { persistSession: false } })
}

const a = anon()
const b = anon()

console.log('\n1. הרשמה והתחברות')
await check('הרשמה יוצרת משתמש וסשן', async () => {
  const { data, error } = await a.auth.signUp(userA)
  assert(!error, error?.message)
  assert(
    data.session,
    'לא התקבל סשן — כנראה מופעל אימות אימייל בפרויקט'
  )
})

await check('התחברות בסיסמה שגויה נכשלת', async () => {
  const { error } = await anon().auth.signInWithPassword({
    email: userA.email,
    password: 'wrong-password',
  })
  assert(error, 'התחברות עם סיסמה שגויה הצליחה')
})

console.log('\n2. הקמת עסק')
let bizA
await check('create_business מקים עסק ומצרף בעלים', async () => {
  const { data, error } = await a.rpc('create_business', {
    p_name: 'עסק בדיקה א',
    p_tax_id: '514598234',
    p_business_type: 'licensed',
  })
  assert(!error, error?.message)
  bizA = data
  assert(bizA?.id, 'לא הוחזר עסק')

  const { data: members } = await a.from('business_members').select('*')
  assert(members.length === 1 && members[0].role === 'owner',
    `חברות שגויה: ${JSON.stringify(members)}`)
})

await check('עוסק פטור מקבל מע"מ 0', async () => {
  const { data } = await a.rpc('create_business', {
    p_name: 'פטור בדיקה',
    p_tax_id: '12345678',
    p_business_type: 'exempt',
  })
  assert(Number(data.default_vat_rate) === 0, `vat=${data.default_vat_rate}`)
})

await check('ח.פ לא תקין נדחה', async () => {
  const { error } = await a.rpc('create_business', {
    p_name: 'שגוי', p_tax_id: 'abc', p_business_type: 'licensed',
  })
  assert(error, 'ח.פ לא תקין התקבל')
})

await check('משתמש לא מחובר אינו יכול להקים עסק', async () => {
  const { error } = await anon().rpc('create_business', {
    p_name: 'אנונימי', p_tax_id: '514598234', p_business_type: 'licensed',
  })
  assert(error, 'משתמש אנונימי הקים עסק')
})

console.log('\n3. הפקת מסמך דרך הלקוח')
await check('לקוח, שורות והפקה', async () => {
  const { data: cust, error: e1 } = await a
    .from('customers')
    .insert({ business_id: bizA.id, name: 'דני כהן', phone: '0501234567' })
    .select()
    .single()
  assert(!e1, e1?.message)

  const { data: doc, error: e2 } = await a
    .from('documents')
    .insert({
      business_id: bizA.id,
      doc_type: 'tax_invoice_receipt',
      customer_id: cust.id,
    })
    .select()
    .single()
  assert(!e2, e2?.message)

  const { error: e3 } = await a.from('document_lines').insert({
    document_id: doc.id, line_no: 1, description: 'ייעוץ',
    quantity: 2, unit_price: 500, vat_rate: 18,
  })
  assert(!e3, e3?.message)

  const { error: e4 } = await a.from('document_payments').insert({
    document_id: doc.id, method: 'bit', amount: 1180,
  })
  assert(!e4, e4?.message)

  const { data: issued, error: e5 } = await a
    .rpc('issue_document', { p_document_id: doc.id })
    .single()
  assert(!e5, e5?.message)
  assert(Number(issued.total) === 1180, `total=${issued.total}`)
  assert(issued.display_number?.includes('-'), `מספר: ${issued.display_number}`)
  assert(issued.customer_snapshot?.name === 'דני כהן', 'snapshot לא נשמר')
})

console.log('\n4. בידוד בין משתמשים')
await check('משתמש ב אינו רואה את המסמכים של א', async () => {
  const { error } = await b.auth.signUp(userB)
  assert(!error, error?.message)

  const { data: docs } = await b.from('documents').select('*')
  assert(docs?.length === 0, `משתמש ב רואה ${docs?.length} מסמכים של א`)

  const { data: customers } = await b.from('customers').select('*')
  assert(customers?.length === 0, `משתמש ב רואה ${customers?.length} לקוחות`)

  const { data: biz } = await b.from('businesses').select('*')
  assert(biz?.length === 0, `משתמש ב רואה ${biz?.length} עסקים`)
})

await check('משתמש ב אינו יכול לכתוב לעסק של א', async () => {
  const { error } = await b
    .from('customers')
    .insert({ business_id: bizA.id, name: 'חדירה' })
  assert(error, 'משתמש ב הצליח להוסיף לקוח לעסק של א')
})

// ------------------------------------------------------------
// ניקוי: דורש הרשאות מלאות, ולכן דרך חיבור ישיר
// ------------------------------------------------------------
const admin = await connect()
const GUARDS = [
  ['documents', 't_documents_no_delete'],
  ['document_lines', 't_lines_locked'],
  ['document_payments', 't_payments_locked'],
]
for (const [t, g] of GUARDS) await admin.query(`alter table ${t} disable trigger ${g}`)
try {
  // סדר הפוך: documents.issued_by מפנה ל-auth.users בלי ON DELETE,
  // כך שמשתמש שהפיק מסמכים אינו נמחק — שרשרת הביקורת אינה נשברת.
  // לכן העסקים (ואיתם המסמכים) יורדים ראשונים.
  await admin.query(
    `delete from businesses where name in ('עסק בדיקה א', 'פטור בדיקה')`)
  await admin.query(
    `delete from auth.users where email in ($1, $2)`, [userA.email, userB.email])
} finally {
  for (const [t, g] of GUARDS) await admin.query(`alter table ${t} enable trigger ${g}`)
}
const { rows } = await admin.query('select count(*)::int n from businesses')
console.log(`\nניקוי: נותרו ${rows[0].n} עסקים`)
await admin.end()

console.log(`${'─'.repeat(40)}`)
console.log(`עברו: ${pass}   נכשלו: ${fail}`)
process.exit(fail > 0 ? 1 : 0)
