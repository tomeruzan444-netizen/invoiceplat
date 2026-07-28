// טיפוסים התואמים לסכימה ב-db/migrations.
// כשמשנים את ה-DB יש לעדכן כאן (או להריץ supabase gen types).

export type DocumentType =
  | 'receipt'
  | 'tax_invoice'
  | 'tax_invoice_receipt'
  | 'credit_note'
  | 'proforma'

export type DocumentStatus = 'draft' | 'issued' | 'cancelled'

export type PaymentMethod =
  | 'cash'
  | 'check'
  | 'bank_transfer'
  | 'credit_card'
  | 'bit'
  | 'paybox'
  | 'other'

export type SendChannel = 'email' | 'whatsapp' | 'link' | 'manual'
export type SendStatus = 'queued' | 'sent' | 'delivered' | 'read' | 'failed'
export type QuoteStatus =
  | 'draft' | 'sent' | 'viewed' | 'accepted' | 'rejected' | 'expired'

export const DOC_TYPE_LABEL: Record<DocumentType, string> = {
  receipt: 'קבלה',
  tax_invoice: 'חשבונית מס',
  tax_invoice_receipt: 'חשבונית מס קבלה',
  credit_note: 'חשבונית זיכוי',
  proforma: 'חשבונית עסקה',
}

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  cash: 'מזומן',
  check: 'שיק',
  bank_transfer: 'העברה בנקאית',
  credit_card: 'כרטיס אשראי',
  bit: 'ביט',
  paybox: 'פייבוקס',
  other: 'אחר',
}

export interface Business {
  id: string
  name: string
  legal_name: string | null
  tax_id: string
  business_type: 'exempt' | 'licensed' | 'company'
  address: string | null
  city: string | null
  phone: string | null
  email: string | null
  logo_url: string | null
  default_vat_rate: number
  currency: string
  brand_color: string | null
  invoice_footer: string | null
}

export interface Customer {
  id: string
  business_id: string
  name: string
  tax_id: string | null
  email: string | null
  phone: string | null
  address: string | null
  city: string | null
  notes: string | null
  archived_at: string | null
}

export interface Item {
  id: string
  business_id: string
  name: string
  description: string | null
  unit_price: number
  vat_rate: number | null
  unit: string | null
}

export interface DocumentLine {
  id: string
  document_id: string
  line_no: number
  item_id: string | null
  description: string
  quantity: number
  unit_price: number
  discount_pct: number
  vat_rate: number
  line_total: number
}

export interface DocumentPayment {
  id: string
  document_id: string
  method: PaymentMethod
  amount: number
  paid_at: string
  details: Record<string, unknown>
}

export interface Document {
  id: string
  business_id: string
  doc_type: DocumentType
  status: DocumentStatus
  number: number | null
  display_number: string | null
  customer_id: string | null
  customer_snapshot: Partial<Customer> | null
  business_snapshot: Partial<Business> | null
  issue_date: string
  currency: string
  subtotal: number
  discount_amount: number
  vat_amount: number
  total: number
  notes: string | null
  allocation_number: string | null
  allocation_status: 'not_required' | 'pending' | 'approved' | 'rejected' | null
  cancelled_at: string | null
  cancelled_reason: string | null
  pdf_url: string | null
  print_count: number
  issued_at: string | null
  created_at: string
}

export interface DocumentSend {
  id: string
  document_id: string
  channel: SendChannel
  recipient: string
  status: SendStatus
  error: string | null
  queued_at: string
  sent_at: string | null
  delivered_at: string | null
  read_at: string | null
}

/** שורה בטופס ההפקה, לפני שנשמרה */
export interface DraftLine {
  key: string
  item_id: string | null
  description: string
  quantity: number
  unit_price: number
  discount_pct: number
  vat_rate: number
}

export interface DraftPayment {
  key: string
  method: PaymentMethod
  amount: number
  paid_at: string
  details: Record<string, string>
}
