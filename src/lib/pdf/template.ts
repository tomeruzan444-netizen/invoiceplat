import { formatDate, formatMoney } from '@/lib/calc'
import { DOC_TYPE_LABEL, PAYMENT_LABEL, type DocumentType, type PaymentMethod } from '@/lib/types'

export interface PrintableDocument {
  doc_type: DocumentType
  display_number: string
  issue_date: string
  currency: string
  subtotal: number
  discount_amount: number
  vat_amount: number
  total: number
  notes: string | null
  cancelled_at: string | null
  business: {
    name?: string
    legal_name?: string | null
    tax_id?: string
    business_type?: string
    address?: string | null
    city?: string | null
    phone?: string | null
    email?: string | null
  } | null
  customer: {
    name?: string
    tax_id?: string | null
    address?: string | null
    city?: string | null
    email?: string | null
    phone?: string | null
  } | null
  lines: {
    description: string
    quantity: number
    unit_price: number
    discount_pct: number
    vat_rate: number
    line_total: number
  }[]
  payments: { method: PaymentMethod; amount: number; paid_at: string }[]
}

/** מונע הזרקת HTML מתוך שדות שהמשתמש הקליד */
function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const BUSINESS_TYPE_LABEL: Record<string, string> = {
  exempt: 'עוסק פטור',
  licensed: 'עוסק מורשה',
  company: 'ח.פ',
}

/**
 * HTML של המסמך, מוכן להדפסה ל-PDF.
 *
 * הכל מוטמע — אין קריאות רשת. הפונט מוזרק כ-base64 על ידי הקורא,
 * כי רינדור ללא גישה לאינטרנט חייב פונט מקומי, אחרת העברית
 * נופלת לפונט ברירת מחדל ומאבדת ניקוד ומרווחים.
 *
 * @param isCopy מסמך שהודפס יותר מפעם אחת חייב לשאת "העתק נאמן למקור"
 */
export function renderDocumentHtml(
  doc: PrintableDocument,
  opts: { fontCss?: string; isCopy?: boolean } = {}
): string {
  const b = doc.business ?? {}
  const c = doc.customer ?? {}
  const currency = doc.currency || 'ILS'
  const money = (n: number) => formatMoney(n, currency)

  const businessTaxLabel = BUSINESS_TYPE_LABEL[b.business_type ?? 'licensed'] ?? 'ח.פ'
  const hasVat = doc.vat_amount > 0

  const rows = doc.lines
    .map(
      (line) => `
      <tr>
        <td>${esc(line.description)}</td>
        <td class="num center">${esc(line.quantity)}</td>
        <td class="num left">${money(line.unit_price)}</td>
        ${doc.lines.some((l) => l.discount_pct > 0)
          ? `<td class="num center">${line.discount_pct > 0 ? esc(line.discount_pct) + '%' : '—'}</td>`
          : ''}
        <td class="num left">${money(line.line_total)}</td>
      </tr>`
    )
    .join('')

  const showDiscountColumn = doc.lines.some((l) => l.discount_pct > 0)

  const payments = doc.payments
    .map(
      (p) => `
      <div class="pay-row">
        <span>${esc(PAYMENT_LABEL[p.method] ?? p.method)}</span>
        <span class="num">${money(p.amount)}</span>
      </div>`
    )
    .join('')

  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<title>${esc(DOC_TYPE_LABEL[doc.doc_type])} ${esc(doc.display_number)}</title>
<style>
  ${opts.fontCss ?? ''}

  @page { size: A4; margin: 14mm 12mm; }

  * { box-sizing: border-box; }

  body {
    font-family: 'DocFont', 'Arial', sans-serif;
    color: #0f172a;
    margin: 0;
    font-size: 11pt;
    line-height: 1.5;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  /* מספרים תמיד משמאל לימין, גם בתוך משפט בעברית */
  /* @page חל על הדפסה בלבד. בתצוגת מסך (iframe בעמוד הציבורי,
     או פתיחה ישירה) הטקסט היה נצמד לקצה ונחתך. */
  @media screen {
    body { padding: 14mm 12mm; }
  }

  .num { direction: ltr; unicode-bidi: isolate; font-variant-numeric: tabular-nums; }
  .left { text-align: left; }
  .center { text-align: center; }

  header { display: flex; justify-content: space-between; gap: 16px;
           border-bottom: 2px solid #0f172a; padding-bottom: 12px; }
  .biz-name { font-size: 16pt; font-weight: 700; }
  .muted { color: #64748b; font-size: 9.5pt; }

  .doc-title { font-size: 15pt; font-weight: 700; text-align: left; }
  .doc-meta { text-align: left; }

  .parties { margin-top: 18px; }
  .label { color: #64748b; font-size: 9pt; }
  .party-name { font-weight: 600; font-size: 12pt; }

  table { width: 100%; border-collapse: collapse; margin-top: 18px; }
  th { text-align: right; font-size: 9.5pt; color: #475569; font-weight: 600;
       border-bottom: 1px solid #cbd5e1; padding: 6px 4px; }
  th.left { text-align: left; }
  th.center { text-align: center; }
  td { padding: 7px 4px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }

  .totals { margin-top: 14px; margin-right: auto; width: 46%; }
  .totals div { display: flex; justify-content: space-between; padding: 3px 0; }
  .totals .grand { border-top: 1.5px solid #0f172a; margin-top: 5px; padding-top: 7px;
                   font-weight: 700; font-size: 12.5pt; }

  .pay { margin-top: 16px; padding-top: 10px; border-top: 1px solid #e2e8f0; }
  .pay-row { display: flex; justify-content: space-between; max-width: 46%;
             margin-right: auto; padding: 2px 0; }

  .notes { margin-top: 16px; padding-top: 10px; border-top: 1px solid #e2e8f0;
           color: #334155; font-size: 10pt; white-space: pre-wrap; }

  footer { margin-top: 26px; padding-top: 10px; border-top: 1px solid #e2e8f0;
           color: #64748b; font-size: 8.5pt; display: flex;
           justify-content: space-between; }

  .stamp { position: fixed; top: 44%; left: 0; right: 0; text-align: center;
           font-size: 46pt; font-weight: 800; color: rgba(220,38,38,.13);
           transform: rotate(-22deg); letter-spacing: 6px; }
  .copy-mark { text-align: left; color: #64748b; font-size: 9pt; margin-top: 2px; }
</style>
</head>
<body>
${doc.cancelled_at ? '<div class="stamp">מבוטל</div>' : ''}

<header>
  <div>
    <div class="biz-name">${esc(b.name)}</div>
    <div class="muted">
      ${businessTaxLabel} <span class="num">${esc(b.tax_id)}</span>
      ${b.address ? '<br>' + esc(b.address) + (b.city ? ', ' + esc(b.city) : '') : ''}
      ${b.phone ? '<br>טל׳ <span class="num">' + esc(b.phone) + '</span>' : ''}
      ${b.email ? '<br>' + esc(b.email) : ''}
    </div>
  </div>
  <div class="doc-meta">
    <div class="doc-title">${esc(DOC_TYPE_LABEL[doc.doc_type])}</div>
    <div class="num">${esc(doc.display_number)}</div>
    <div class="muted num">${esc(formatDate(doc.issue_date))}</div>
    ${opts.isCopy ? '<div class="copy-mark">העתק נאמן למקור</div>' : ''}
  </div>
</header>

<div class="parties">
  <div class="label">לכבוד</div>
  <div class="party-name">${esc(c.name ?? '—')}</div>
  <div class="muted">
    ${c.tax_id ? 'ח.פ/ת.ז <span class="num">' + esc(c.tax_id) + '</span>' : ''}
    ${c.address ? '<br>' + esc(c.address) + (c.city ? ', ' + esc(c.city) : '') : ''}
  </div>
</div>

<table>
  <thead>
    <tr>
      <th>תיאור</th>
      <th class="center">כמות</th>
      <th class="left">מחיר</th>
      ${showDiscountColumn ? '<th class="center">הנחה</th>' : ''}
      <th class="left">סה״כ</th>
    </tr>
  </thead>
  <tbody>${rows}</tbody>
</table>

<div class="totals">
  <div><span>סה״כ לפני מע״מ</span><span class="num">${money(doc.subtotal)}</span></div>
  ${doc.discount_amount > 0
    ? `<div><span>הנחה</span><span class="num">−${money(doc.discount_amount)}</span></div>`
    : ''}
  ${hasVat
    ? `<div><span>מע״מ</span><span class="num">${money(doc.vat_amount)}</span></div>`
    : '<div><span class="muted">עוסק פטור — ללא מע״מ</span><span></span></div>'}
  <div class="grand"><span>סה״כ לתשלום</span><span class="num">${money(doc.total)}</span></div>
</div>

${doc.payments.length
  ? `<div class="pay"><div class="label">אמצעי תשלום</div>${payments}</div>`
  : ''}

${doc.notes ? `<div class="notes">${esc(doc.notes)}</div>` : ''}

<footer>
  <span>${esc(b.name)}</span>
  <span>הופק באמצעות מערכת הקבלות</span>
</footer>
</body>
</html>`
}
