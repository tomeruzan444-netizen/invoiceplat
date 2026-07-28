'use client'

import { useMemo, useRef, useState } from 'react'
import type { Customer } from '@/lib/types'

interface Props {
  customers: Customer[]
  value: Customer | null
  onSelect: (customer: Customer | null) => void
  /** שם שהוקלד ולא תואם ללקוח קיים — ייווצר כלקוח חדש בהפקה */
  onNewName: (name: string) => void
}

/**
 * בחירת לקוח בהקלדה. אין מסך נפרד ליצירת לקוח:
 * מקלידים שם שלא קיים, ובוחרים "הוסף כלקוח חדש".
 */
export function CustomerPicker({ customers, value, onSelect, onNewName }: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return customers.slice(0, 8)
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone?.includes(q) ||
          c.tax_id?.includes(q)
      )
      .slice(0, 8)
  }, [customers, query])

  const exactMatch = matches.some(
    (c) => c.name.toLowerCase() === query.trim().toLowerCase()
  )
  const canCreate = query.trim().length > 1 && !exactMatch

  function choose(customer: Customer) {
    onSelect(customer)
    setQuery('')
    setOpen(false)
  }

  function createNew() {
    onNewName(query.trim())
    setQuery('')
    setOpen(false)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const optionCount = matches.length + (canCreate ? 1 : 0)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlight((h) => (h + 1) % Math.max(optionCount, 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((h) => (h - 1 + optionCount) % Math.max(optionCount, 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (highlight < matches.length) choose(matches[highlight])
      else if (canCreate) createNew()
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2.5">
        <div className="min-w-0">
          <div className="truncate font-medium">{value.name}</div>
          {(value.phone || value.email) && (
            <div className="num truncate text-sm text-slate-500">
              {value.phone ?? value.email}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            onSelect(null)
            requestAnimationFrame(() => inputRef.current?.focus())
          }}
          className="shrink-0 rounded px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
        >
          החלף
        </button>
      </div>
    )
  }

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="text"
        className="field"
        placeholder="שם לקוח, טלפון או ח.פ"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
          setHighlight(0)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          // ההשהיה נותנת ל-onMouseDown של האפשרויות לרוץ קודם.
          setTimeout(() => {
            setOpen(false)
            // שם שהוקלד ולא נבחר מהרשימה נחשב ללקוח חדש. בלי זה
            // המשתמש מקליד שם, רואה אותו בשדה, ולא מבין למה
            // הטופס טוען שאין לקוח. אם נבחר לקוח מהרשימה,
            // choose() כבר איפס את השדה ולא נגיע לכאן.
            const typed = query.trim()
            if (typed.length > 1) onNewName(typed)
          }, 150)
        }}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-expanded={open}
        aria-controls="customer-options"
        aria-autocomplete="list"
      />

      {open && (matches.length > 0 || canCreate) && (
        <ul
          id="customer-options"
          role="listbox"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {matches.map((c, i) => (
            <li
              key={c.id}
              role="option"
              aria-selected={i === highlight}
              onMouseDown={() => choose(c)}
              onMouseEnter={() => setHighlight(i)}
              className={`cursor-pointer px-3 py-2 ${
                i === highlight ? 'bg-brand-50' : ''
              }`}
            >
              <div className="font-medium">{c.name}</div>
              {c.phone && <div className="num text-sm text-slate-500">{c.phone}</div>}
            </li>
          ))}

          {canCreate && (
            <li
              role="option"
              aria-selected={highlight === matches.length}
              onMouseDown={createNew}
              onMouseEnter={() => setHighlight(matches.length)}
              className={`cursor-pointer border-t border-slate-100 px-3 py-2 text-brand-700 ${
                highlight === matches.length ? 'bg-brand-50' : ''
              }`}
            >
              הוסף לקוח חדש: <span className="font-medium">{query.trim()}</span>
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
