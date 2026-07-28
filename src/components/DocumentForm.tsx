'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CustomerPicker } from './CustomerPicker'
import { createAndIssueDocument } from '@/app/(app)/documents/new/actions'
import {
  computeTotals,
  formatMoney,
  lineTotal,
  paymentsBalanced,
  paymentsTotal,
} from '@/lib/calc'
import {
  DOC_TYPE_LABEL,
  PAYMENT_LABEL,
  type Business,
  type Customer,
  type DocumentType,
  type DraftLine,
  type DraftPayment,
  type Item,
  type PaymentMethod,
} from '@/lib/types'

interface Props {
  business: Business
  customers: Customer[]
  items: Item[]
}

const DOC_TYPES: DocumentType[] = ['tax_invoice_receipt', 'receipt', 'tax_invoice']

let keyCounter = 0
const nextKey = () => `k${++keyCounter}`

function emptyLine(vatRate: number): DraftLine {
  return {
    key: nextKey(),
    item_id: null,
    description: '',
    quantity: 1,
    unit_price: 0,
    discount_pct: 0,
    vat_rate: vatRate,
  }
}

export function DocumentForm({ business, customers, items }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  const [docType, setDocType] = useState<DocumentType>('tax_invoice_receipt')
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [newCustomerName, setNewCustomerName] = useState<string | null>(null)
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [lines, setLines] = useState<DraftLine[]>([emptyLine(business.default_vat_rate)])
  const [payments, setPayments] = useState<DraftPayment[]>([])
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  const totals = useMemo(() => computeTotals(lines), [lines])
  const needsPayment = docType === 'receipt' || docType === 'tax_invoice_receipt'

  // תשלום ראשון נפתח אוטומטית על מלוא הסכום — המקרה הנפוץ ביותר.
  useEffect(() => {
    if (needsPayment && payments.length === 0 && totals.total > 0) {
      setPayments([
        {
          key: nextKey(),
          method: 'bank_transfer',
          amount: totals.total,
          paid_at: issueDate,
          details: {},
        },
      ])
    }
  }, [needsPayment, payments.length, totals.total, issueDate])

  // תשלום יחיד עוקב אחרי הסכום. שניים ומעלה — המשתמש שולט.
  useEffect(() => {
    if (payments.length === 1 && needsPayment) {
      setPayments((prev) =>
        prev[0].amount === totals.total ? prev : [{ ...prev[0], amount: totals.total }]
      )
    }
  }, [totals.total, payments.length, needsPayment])

  function updateLine(key: string, patch: Partial<DraftLine>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  }

  function applyItem(key: string, name: string) {
    const match = items.find((i) => i.name === name)
    if (match) {
      updateLine(key, {
        item_id: match.id,
        description: match.name,
        unit_price: match.unit_price,
        vat_rate: match.vat_rate ?? business.default_vat_rate,
      })
    } else {
      updateLine(key, { item_id: null, description: name })
    }
  }

  function addLine() {
    setLines((prev) => [...prev, emptyLine(business.default_vat_rate)])
  }

  function removeLine(key: string) {
    setLines((prev) => (prev.length === 1 ? prev : prev.filter((l) => l.key !== key)))
  }

  const balanced = !needsPayment || paymentsBalanced(totals, payments)
  const hasCustomer = Boolean(customer || newCustomerName)
  const hasContent = lines.some((l) => l.description.trim() && l.unit_price >= 0) && totals.total > 0
  const canSubmit = hasCustomer && hasContent && balanced && !pending

  // כפתור מושבת בלי הסבר הוא מבוי סתום. תמיד אומרים מה חסר.
  const blockReason = !hasCustomer
    ? 'בחר לקוח'
    : !hasContent
      ? 'הוסף שורה עם תיאור וסכום'
      : !balanced
        ? 'התשלום אינו תואם את הסכום'
        : null

  function submit() {
    setError(null)
    startTransition(async () => {
      const result = await createAndIssueDocument({
        doc_type: docType,
        customer_id: customer?.id ?? null,
        new_customer: newCustomerName
          ? { name: newCustomerName, phone: null, email: null, tax_id: null }
          : null,
        issue_date: issueDate,
        discount_amount: 0,
        notes: notes || null,
        lines: lines
          .filter((l) => l.description.trim())
          .map(({ key, ...rest }) => rest),
        payments: needsPayment
          ? payments.map(({ key, ...rest }) => rest)
          : [],
      })

      if (!result.ok) {
        setError(result.error)
        return
      }
      router.push(`/documents/${result.documentId}?issued=1`)
    })
  }

  // Ctrl+Enter מפיק מכל מקום בטופס
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && canSubmit) {
        e.preventDefault()
        submit()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-32">
      {/* סוג מסמך */}
      <div className="card p-4">
        <div role="radiogroup" aria-label="סוג מסמך" className="flex flex-wrap gap-2">
          {DOC_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={docType === t}
              onClick={() => setDocType(t)}
              className={`rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                docType === t
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {DOC_TYPE_LABEL[t]}
            </button>
          ))}
        </div>
      </div>

      {/* לקוח + תאריך */}
      <div className="card space-y-4 p-4">
        <div>
          <label className="mb-1.5 block text-sm font-medium text-slate-700">לקוח</label>
          {newCustomerName ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-brand-300 bg-brand-50 px-3 py-2.5">
              <div>
                <div className="font-medium">{newCustomerName}</div>
                <div className="text-sm text-brand-700">לקוח חדש — ייווצר בהפקה</div>
              </div>
              <button
                type="button"
                onClick={() => setNewCustomerName(null)}
                className="rounded px-2 py-1 text-sm text-slate-600 hover:bg-white"
              >
                החלף
              </button>
            </div>
          ) : (
            <CustomerPicker
              customers={customers}
              value={customer}
              onSelect={setCustomer}
              onNewName={setNewCustomerName}
            />
          )}
        </div>

        <div>
          <label htmlFor="issue-date" className="mb-1.5 block text-sm font-medium text-slate-700">
            תאריך
          </label>
          <input
            id="issue-date"
            type="date"
            className="field num"
            value={issueDate}
            onChange={(e) => setIssueDate(e.target.value)}
          />
        </div>
      </div>

      {/* שורות */}
      <div className="card p-4">
        <h2 className="mb-3 text-sm font-medium text-slate-700">פירוט</h2>
        <datalist id="item-names">
          {items.map((i) => (
            <option key={i.id} value={i.name} />
          ))}
        </datalist>

        <div className="space-y-3">
          {lines.map((line, index) => (
            <div key={line.key} className="rounded-lg border border-slate-200 p-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  list="item-names"
                  className="field"
                  placeholder={`תיאור השירות או המוצר${index === 0 ? '' : ' (שורה ' + (index + 1) + ')'}`}
                  aria-label={`תיאור שורה ${index + 1}`}
                  value={line.description}
                  onChange={(e) => applyItem(line.key, e.target.value)}
                />
                {lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeLine(line.key)}
                    aria-label={`מחק שורה ${index + 1}`}
                    className="shrink-0 rounded-lg px-3 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-end gap-2">
                <div className="w-20">
                  <label className="mb-1 block text-xs text-slate-500">כמות</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    className="field num px-2 py-2"
                    value={line.quantity}
                    onChange={(e) =>
                      updateLine(line.key, { quantity: Number(e.target.value) || 0 })
                    }
                  />
                </div>
                <div className="w-28">
                  <label className="mb-1 block text-xs text-slate-500">מחיר ליחידה</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    className="field num px-2 py-2"
                    value={line.unit_price}
                    onChange={(e) =>
                      updateLine(line.key, { unit_price: Number(e.target.value) || 0 })
                    }
                  />
                </div>
                <div className="w-20">
                  <label className="mb-1 block text-xs text-slate-500">הנחה %</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={100}
                    className="field num px-2 py-2"
                    value={line.discount_pct}
                    onChange={(e) =>
                      updateLine(line.key, { discount_pct: Number(e.target.value) || 0 })
                    }
                  />
                </div>
                <div className="mr-auto pb-2 text-sm text-slate-600">
                  <span className="num font-medium">
                    {formatMoney(lineTotal(line), business.currency)}
                  </span>
                  <span className="text-slate-400"> לפני מע״מ</span>
                </div>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={addLine}
          className="mt-3 text-sm font-medium text-brand-700 hover:text-brand-900"
        >
          + הוסף שורה
        </button>
      </div>

      {/* תשלום */}
      {needsPayment && (
        <div className="card p-4">
          <h2 className="mb-3 text-sm font-medium text-slate-700">תשלום</h2>
          <div className="space-y-2">
            {payments.map((p, i) => (
              <div key={p.key} className="flex flex-wrap items-end gap-2">
                <div className="min-w-[10rem] flex-1">
                  <label className="mb-1 block text-xs text-slate-500">אמצעי</label>
                  <select
                    className="field"
                    aria-label={`אמצעי תשלום ${i + 1}`}
                    value={p.method}
                    onChange={(e) =>
                      setPayments((prev) =>
                        prev.map((x) =>
                          x.key === p.key
                            ? { ...x, method: e.target.value as PaymentMethod }
                            : x
                        )
                      )
                    }
                  >
                    {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_LABEL[m]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="w-32">
                  <label className="mb-1 block text-xs text-slate-500">סכום</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    className="field num"
                    value={p.amount}
                    onChange={(e) =>
                      setPayments((prev) =>
                        prev.map((x) =>
                          x.key === p.key
                            ? { ...x, amount: Number(e.target.value) || 0 }
                            : x
                        )
                      )
                    }
                  />
                </div>
                {payments.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPayments((prev) => prev.filter((x) => x.key !== p.key))
                    }
                    aria-label={`מחק תשלום ${i + 1}`}
                    className="rounded-lg px-3 py-2.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              setPayments((prev) => [
                ...prev,
                {
                  key: nextKey(),
                  method: 'cash',
                  amount: Math.max(totals.total - paymentsTotal(prev), 0),
                  paid_at: issueDate,
                  details: {},
                },
              ])
            }
            className="mt-3 text-sm font-medium text-brand-700 hover:text-brand-900"
          >
            + פיצול לאמצעי נוסף
          </button>

          {!balanced && (
            <p role="alert" className="mt-3 text-sm text-amber-700">
              סכום התשלומים ({formatMoney(paymentsTotal(payments))}) אינו תואם את סכום
              המסמך ({formatMoney(totals.total)}).
            </p>
          )}
        </div>
      )}

      <div className="card p-4">
        <label htmlFor="notes" className="mb-1.5 block text-sm font-medium text-slate-700">
          הערות (יופיעו במסמך)
        </label>
        <textarea
          id="notes"
          rows={2}
          className="field"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* סרגל סיכום קבוע - תמיד גלוי, גם בנייד */}
      <div className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-4 p-3">
          <div className="min-w-0 flex-1 text-sm">
            <div className="flex justify-between text-slate-500">
              <span>לפני מע״מ</span>
              <span className="num">{formatMoney(totals.subtotal, business.currency)}</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>מע״מ</span>
              <span className="num">{formatMoney(totals.vat, business.currency)}</span>
            </div>
            <div className="flex justify-between text-base font-semibold text-slate-900">
              <span>לתשלום</span>
              <span className="num">{formatMoney(totals.total, business.currency)}</span>
            </div>
          </div>
          <div className="shrink-0 text-center">
            <button
              type="button"
              onClick={submit}
              disabled={!canSubmit}
              className="btn-primary px-6 py-3"
            >
              {pending ? 'מפיק…' : 'הפק ושלח'}
            </button>
            {blockReason && (
              <div className="mt-1 text-xs text-amber-700">{blockReason}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
