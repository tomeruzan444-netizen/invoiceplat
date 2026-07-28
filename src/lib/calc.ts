import type { DraftLine, DraftPayment } from './types'

/**
 * חישובי סכומים.
 *
 * חשוב: הפונקציות כאן מחקות בדיוק את החישוב ב-SQL
 * (calc_line_total ו-issue_document). הן משמשות לתצוגה חיה בלבד —
 * הסכום המחייב הוא זה שה-DB מחשב בהפקה. אם השניים לא יתאימו,
 * ההפקה תיכשל ולא תיווצר קבלה שגויה.
 */

/** עיגול לאגורות. Math.round לבדו שוגה על 1.005 בגלל ייצוג בינארי. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function lineTotal(line: Pick<DraftLine, 'quantity' | 'unit_price' | 'discount_pct'>): number {
  return round2(line.quantity * line.unit_price * (1 - line.discount_pct / 100))
}

export interface Totals {
  subtotal: number      // לפני מע"מ, אחרי הנחות שורה
  discount: number      // הנחה כללית על המסמך
  vat: number
  total: number         // לתשלום
}

export function computeTotals(lines: DraftLine[], documentDiscount = 0): Totals {
  let subtotal = 0
  let vat = 0

  for (const line of lines) {
    const net = lineTotal(line)
    subtotal += net
    // המע"מ מעוגל פר-שורה, כמו ב-SQL. עיגול על הסכום הכולל היה
    // יוצר פער של אגורות מול המסמך שנשמר.
    vat += round2((net * line.vat_rate) / 100)
  }

  subtotal = round2(subtotal)
  vat = round2(vat)
  const discount = round2(documentDiscount)

  return { subtotal, discount, vat, total: round2(subtotal - discount + vat) }
}

export function paymentsTotal(payments: DraftPayment[]): number {
  return round2(payments.reduce((sum, p) => sum + (p.amount || 0), 0))
}

/** האם התשלומים מסתכמים בדיוק לסכום המסמך (תנאי להפקת קבלה) */
export function paymentsBalanced(totals: Totals, payments: DraftPayment[]): boolean {
  return Math.abs(paymentsTotal(payments) - totals.total) < 0.005
}

const ILS = new Intl.NumberFormat('he-IL', {
  style: 'currency',
  currency: 'ILS',
  minimumFractionDigits: 2,
})

export function formatMoney(n: number, currency = 'ILS'): string {
  if (currency === 'ILS') return ILS.format(n || 0)
  return new Intl.NumberFormat('he-IL', { style: 'currency', currency }).format(n || 0)
}

export function formatDate(d: string | Date): string {
  const date = typeof d === 'string' ? new Date(d) : d
  return new Intl.DateTimeFormat('he-IL', { dateStyle: 'short' }).format(date)
}

/**
 * נרמול טלפון ישראלי ל-E.164 עבור וואטסאפ.
 * מחזיר null אם המספר לא תקין — עדיף לא לשלוח מאשר לשלוח לזר.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null
  const digits = raw.replace(/\D/g, '')

  if (digits.startsWith('972')) {
    return digits.length === 12 ? `+${digits}` : null
  }
  if (digits.startsWith('0')) {
    // 05X-XXXXXXX (10 ספרות) או קווי 0X-XXXXXXX (9)
    if (digits.length === 10 || digits.length === 9) {
      return `+972${digits.slice(1)}`
    }
    return null
  }
  return null
}

/**
 * ולידציה של ח.פ / ת.ז לפי ספרת ביקורת.
 * שדה ריק תקין — לא כל לקוח חייב מספר.
 */
export function isValidTaxId(raw: string | null | undefined): boolean {
  if (!raw) return true
  const digits = raw.replace(/\D/g, '')
  if (digits.length !== 9) return false

  let sum = 0
  for (let i = 0; i < 9; i++) {
    let n = Number(digits[i]) * ((i % 2) + 1)
    if (n > 9) n -= 9
    sum += n
  }
  return sum % 10 === 0
}
