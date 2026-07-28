// בדיקות אמת על ה-DB החי.
// כל בדיקה מנסה לשבור מנגנון הגנה ומצפה שהוא יחזיק.
// הנתונים נמחקים בסוף.
import { connect } from './db.mjs'
import pg from 'pg'

const client = await connect()
let pass = 0
let fail = 0

async function check(name, fn) {
  try {
    await fn()
    console.log(`  ✓ ${name}`)
    pass++
  } catch (err) {
    console.log(`  ✗ ${name}`)
    console.log(`     ${err.message}`)
    fail++
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}

/** מצפה שהפעולה תיכשל, ושהשגיאה תכיל טקסט מסוים */
async function expectFailure(fn, contains, label) {
  try {
    await fn()
  } catch (err) {
    assert(
      err.message.includes(contains),
      `נכשל אבל מסיבה אחרת: ${err.message}`
    )
    return
  }
  throw new Error(`${label} — הפעולה הצליחה במקום להיחסם`)
}

// ------------------------------------------------------------
// הקמת נתוני בדיקה
// ------------------------------------------------------------
const { rows: [bizA] } = await client.query(`
  insert into businesses (name, tax_id) values ('בדיקה א', '514598234')
  returning *`)
const { rows: [bizB] } = await client.query(`
  insert into businesses (name, tax_id) values ('בדיקה ב', '515832457')
  returning *`)
const { rows: [cust] } = await client.query(
  `insert into customers (business_id, name, phone)
   values ($1, 'לקוח בדיקה', '+972501234567') returning *`, [bizA.id])

async function makeDraft(type = 'tax_invoice_receipt', price = 1000) {
  const { rows: [doc] } = await client.query(
    `insert into documents (business_id, doc_type, customer_id)
     values ($1, $2, $3) returning *`, [bizA.id, type, cust.id])
  await client.query(
    `insert into document_lines (document_id, line_no, description, quantity, unit_price, vat_rate)
     values ($1, 1, 'שירות בדיקה', 1, $2, 18)`, [doc.id, price])
  return doc
}

console.log('\n1. חישוב סכומים ומע"מ')
await check('סכום מחושב מהשורות, לא מהקלט', async () => {
  const doc = await makeDraft('tax_invoice', 1000)
  const { rows: [issued] } = await client.query(
    'select * from issue_document($1)', [doc.id])
  assert(Number(issued.subtotal) === 1000, `subtotal=${issued.subtotal}`)
  assert(Number(issued.vat_amount) === 180, `vat=${issued.vat_amount}`)
  assert(Number(issued.total) === 1180, `total=${issued.total}`)
})

console.log('\n2. מספור עוקב')
await check('שתי הפקות מקבילות → שני מספרים שונים, בלי חורים', async () => {
  const drafts = await Promise.all(
    Array.from({ length: 8 }, () => makeDraft('receipt', 100)))

  // כל הפקה על חיבור נפרד, כדי שיתחרו באמת על המונה
  const results = await Promise.all(drafts.map(async (d) => {
    await client.query(
      `insert into document_payments (document_id, method, amount)
       values ($1, 'cash', 118)`, [d.id])
    const c = new pg.Client(client.connectionParameters)
    await c.connect()
    try {
      const { rows: [doc] } = await c.query('select * from issue_document($1)', [d.id])
      return doc.number
    } finally {
      await c.end()
    }
  }))

  const unique = new Set(results)
  assert(unique.size === 8, `${8 - unique.size} מספרים כפולים: ${results}`)
  const sorted = [...unique].sort((a, b) => a - b)
  for (let i = 1; i < sorted.length; i++) {
    assert(sorted[i] === sorted[i - 1] + 1, `חור ברצף: ${sorted}`)
  }
})

console.log('\n3. אי-שינוי מסמך שהופק')
const issuedDoc = await (async () => {
  const d = await makeDraft('tax_invoice', 500)
  const { rows: [i] } = await client.query('select * from issue_document($1)', [d.id])
  return i
})()

await check('שינוי סכום המסמך נחסם', () =>
  expectFailure(
    () => client.query('update documents set total = 1 where id = $1', [issuedDoc.id]),
    'לא ניתן לשנות מסמך שהופק', 'עדכון total'))

await check('שינוי תאריך המסמך נחסם', () =>
  expectFailure(
    () => client.query(`update documents set issue_date = '2020-01-01' where id = $1`, [issuedDoc.id]),
    'לא ניתן לשנות מסמך שהופק', 'עדכון issue_date'))

await check('מחיקת מסמך שהופק נחסמת', () =>
  expectFailure(
    () => client.query('delete from documents where id = $1', [issuedDoc.id]),
    'לא ניתן למחוק מסמך שהופק', 'מחיקה'))

await check('שינוי שורות במסמך שהופק נחסם', () =>
  expectFailure(
    () => client.query(
      `update document_lines set unit_price = 1 where document_id = $1`, [issuedDoc.id]),
    'לא ניתן לשנות שורות', 'עדכון שורה'))

await check('עדכון pdf_url כן מותר', async () => {
  await client.query(
    `update documents set pdf_url = 'https://x/y.pdf', print_count = 2 where id = $1`,
    [issuedDoc.id])
})

await check('ביטול מותר, ומתעד סיבה', async () => {
  const { rows: [c] } = await client.query(
    `select * from cancel_document($1, 'בדיקה')`, [issuedDoc.id])
  assert(c.status === 'cancelled', `status=${c.status}`)
  assert(c.cancelled_reason === 'בדיקה', 'הסיבה לא נשמרה')
})

await check('ביטול בלי סיבה נחסם', () =>
  expectFailure(
    () => client.query(`select cancel_document($1, '')`, [issuedDoc.id]),
    'סיבת ביטול', 'ביטול ריק'))

console.log('\n4. ולידציות בהפקה')
await check('קבלה בלי תשלום נדחית', async () => {
  const d = await makeDraft('receipt', 200)
  await expectFailure(
    () => client.query('select issue_document($1)', [d.id]),
    'מחייבת רישום תשלום', 'קבלה ללא תשלום')
})

await check('קבלה עם תשלום שאינו תואם נדחית', async () => {
  const d = await makeDraft('receipt', 200)          // סה"כ 236
  await client.query(
    `insert into document_payments (document_id, method, amount)
     values ($1, 'cash', 100)`, [d.id])
  await expectFailure(
    () => client.query('select issue_document($1)', [d.id]),
    'אינו תואם', 'תשלום חלקי')
})

await check('מסמך בלי שורות נדחה', async () => {
  const { rows: [d] } = await client.query(
    `insert into documents (business_id, doc_type, customer_id)
     values ($1, 'tax_invoice', $2) returning *`, [bizA.id, cust.id])
  await expectFailure(
    () => client.query('select issue_document($1)', [d.id]),
    'ללא שורות', 'מסמך ריק')
})

await check('חשבונית מס בלי לקוח נדחית', async () => {
  const { rows: [d] } = await client.query(
    `insert into documents (business_id, doc_type) values ($1, 'tax_invoice')
     returning *`, [bizA.id])
  await client.query(
    `insert into document_lines (document_id, line_no, description, unit_price, vat_rate)
     values ($1, 1, 'x', 100, 18)`, [d.id])
  await expectFailure(
    () => client.query('select issue_document($1)', [d.id]),
    'מחייבת לקוח', 'חשבונית ללא לקוח')
})

console.log('\n5. בידוד בין עסקים (RLS)')
await check('RLS מופעל על כל הטבלאות', async () => {
  const { rows } = await client.query(`
    select tablename from pg_tables t
    where schemaname = 'public'
      and tablename not in ('schema_migrations')
      and not exists (
        select 1 from pg_class c
        where c.relname = t.tablename and c.relrowsecurity)`)
  assert(rows.length === 0, `בלי RLS: ${rows.map(r => r.tablename).join(', ')}`)
})

await check('משתמש של עסק א אינו רואה מסמכים של עסק ב', async () => {
  const { rows: [u] } = await client.query(
    `select id from auth.users limit 1`)

  // מדמים משתמש מחובר: role=authenticated + JWT עם sub של המשתמש
  const fakeUser = u?.id ?? '00000000-0000-0000-0000-000000000001'
  await client.query('begin')
  try {
    await client.query(`set local role authenticated`)
    await client.query(
      `select set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify({ sub: fakeUser, role: 'authenticated' })])

    const { rows } = await client.query('select count(*)::int as n from documents')
    assert(rows[0].n === 0,
      `משתמש בלי חברות בעסק רואה ${rows[0].n} מסמכים`)
  } finally {
    await client.query('rollback')
  }
})

console.log('\n6. הצעות מחיר והמרה')
await check('הצעה מחשבת סכומים ומומרת למסמך', async () => {
  const { rows: [q] } = await client.query(
    `insert into quotes (business_id, customer_id, title)
     values ($1, $2, 'הצעה') returning *`, [bizA.id, cust.id])
  await client.query(
    `insert into quote_lines (quote_id, line_no, description, quantity, unit_price, vat_rate)
     values ($1, 1, 'ייעוץ', 2, 500, 18)`, [q.id])

  const { rows: [after] } = await client.query('select * from quotes where id = $1', [q.id])
  assert(Number(after.total) === 1180, `total=${after.total}`)

  const { rows: [doc] } = await client.query(
    `select * from convert_quote_to_document($1, 'tax_invoice')`, [q.id])
  assert(doc.status === 'draft', 'המסמך אמור להיווצר כטיוטה')

  const { rows: lines } = await client.query(
    'select * from document_lines where document_id = $1', [doc.id])
  assert(lines.length === 1 && Number(lines[0].unit_price) === 500, 'השורות לא הועתקו')

  const { rows: [q2] } = await client.query('select * from quotes where id = $1', [q.id])
  assert(q2.status === 'accepted', 'ההצעה לא סומנה כמאושרת')

  await expectFailure(
    () => client.query(`select convert_quote_to_document($1, 'tax_invoice')`, [q.id]),
    'כבר הומרה', 'המרה כפולה')
})

console.log('\n7. סטטיסטיקות')
await check('dashboard_summary מחזיר נתונים', async () => {
  const { rows } = await client.query(
    `select * from dashboard_summary($1, current_date - 30, current_date)`, [bizA.id])
  assert(rows.length === 1, 'לא הוחזרה שורה')
  assert(Number(rows[0].revenue_gross) > 0, 'הכנסות אפס למרות מסמכים שהופקו')
})

// ------------------------------------------------------------
// ניקוי
// ------------------------------------------------------------
// ההגנות חוסמות גם מחיקת cascade — מנטרלים אותן רק לצורך הניקוי.
// זה אפשרי רק בחיבור ישיר ל-DB; דרך האפליקציה אין דרך להגיע לכאן.
const GUARDS = [
  ['documents', 't_documents_no_delete'],
  ['document_lines', 't_lines_locked'],
  ['document_payments', 't_payments_locked'],
]

for (const [table, trigger] of GUARDS) {
  await client.query(`alter table ${table} disable trigger ${trigger}`)
}
try {
  await client.query('delete from businesses where id = any($1)', [[bizA.id, bizB.id]])
} finally {
  for (const [table, trigger] of GUARDS) {
    await client.query(`alter table ${table} enable trigger ${trigger}`)
  }
}

console.log(`\n${'─'.repeat(40)}`)
console.log(`עברו: ${pass}   נכשלו: ${fail}`)
await client.end()
process.exit(fail > 0 ? 1 : 0)
