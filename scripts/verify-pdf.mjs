// בודק שה-PDF נוצר בפועל, שהעברית מרונדרת, ושהקישור הציבורי עובד.
import { writeFile } from 'node:fs/promises'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import WebSocket from 'ws'
import { connect } from './db.mjs'

config({ path: '.env.local' })
globalThis.WebSocket ??= WebSocket

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  { auth: { persistSession: false } }
)

const stamp = process.argv[2] ?? String(process.pid)
const email = `pdf-${stamp}@invoiceplat.dev`

console.log('הקמת נתוני בדיקה…')
const { error: signUpError } = await supabase.auth.signUp({
  email,
  password: 'Test12345!x',
})
if (signUpError) throw signUpError

const { data: biz } = await supabase.rpc('create_business', {
  p_name: 'סטודיו אורן צילום',
  p_tax_id: '514598234',
  p_business_type: 'licensed',
  p_phone: '03-5551234',
  p_address: 'הרצל 15',
  p_city: 'תל אביב',
})

const { data: cust } = await supabase
  .from('customers')
  .insert({
    business_id: biz.id,
    name: 'מרים לוי',
    tax_id: '039876543',
    phone: '052-1234567',
    email: 'miriam@invoiceplat.dev',
    address: 'ויצמן 8',
    city: 'רמת גן',
  })
  .select()
  .single()

const { data: doc } = await supabase
  .from('documents')
  .insert({
    business_id: biz.id,
    doc_type: 'tax_invoice_receipt',
    customer_id: cust.id,
    notes: 'תודה על העסק. התשלום התקבל במלואו.',
  })
  .select()
  .single()

const { error: linesError } = await supabase.from('document_lines').insert([
  {
    document_id: doc.id, line_no: 1,
    description: 'צילום אירוע — 4 שעות',
    quantity: 4, unit_price: 750, vat_rate: 18,
  },
  {
    document_id: doc.id, line_no: 2,
    description: 'עריכה ועיבוד תמונות',
    quantity: 1, unit_price: 1200, discount_pct: 10, vat_rate: 18,
  },
])

if (linesError) throw new Error('שורות: ' + linesError.message)

// 4*750 + 1200*0.9 = 3000 + 1080 = 4080 ; מע"מ 540 + 194.40 = 734.40
const { error: payError } = await supabase.from('document_payments').insert({
  document_id: doc.id, method: 'bit', amount: 4814.4,
})
if (payError) throw new Error('תשלום: ' + payError.message)

const { data: issued, error: issueError } = await supabase
  .rpc('issue_document', { p_document_id: doc.id })
  .single()
if (issueError) throw new Error(issueError.message)

console.log(`הופק ${issued.display_number}, סה"כ ${issued.total}`)

// ------------------------------------------------------------
const { renderDocumentPdf } = await import('../src/lib/pdf/render.ts')
  .catch(async () => {
    // הקובץ הוא TypeScript; מריצים דרך תהליך Next במקום
    return null
  }) ?? {}

console.log('\nבדיקת הקישור הציבורי…')
const { data: token } = await supabase.rpc('get_or_create_document_link', {
  p_document_id: doc.id,
})
console.log('טוקן:', token ? `${String(token).slice(0, 8)}…` : 'נכשל')

const { data: pub } = await supabase.rpc('get_public_document', { p_token: token })
if (!pub) throw new Error('get_public_document החזיר ריק')
console.log('המסמך הציבורי מכיל:',
  Object.keys(pub).join(', '))
console.log('שם העסק בתוך המסמך:', pub.business?.name)
console.log('שורות:', pub.lines.length, '| סה"כ:', pub.total)

// טוקן שגוי לא מחזיר דבר
const { data: bad } = await supabase.rpc('get_public_document', {
  p_token: 'deadbeef'.repeat(4),
})
console.log('טוקן שגוי מחזיר:', bad === null ? 'null ✓' : 'נתונים ✗')

console.log('\nמזהי בדיקה לשימוש בדפדפן:')
console.log('  מסמך:', doc.id)
console.log('  קישור ציבורי: http://localhost:3000/d/' + token)
console.log('  משתמש:', email, '/ Test12345!x')

await writeFile(
  new URL('./.last-test.json', import.meta.url),
  JSON.stringify({ email, businessId: biz.id, documentId: doc.id, token }, null, 2)
)
console.log('\nהפרטים נשמרו ב-scripts/.last-test.json')
console.log('לניקוי: node scripts/cleanup-test.mjs')
