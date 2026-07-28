'use client'

import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { createBusiness, type OnboardingState } from '@/app/(app)/onboarding/actions'

const TYPES = [
  { value: 'exempt', label: 'עוסק פטור', hint: 'ללא מע״מ' },
  { value: 'licensed', label: 'עוסק מורשה', hint: 'מע״מ 18%' },
  { value: 'company', label: 'חברה בע״מ', hint: 'מע״מ 18%' },
] as const

function SubmitButton() {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className="btn-primary w-full py-3">
      {pending ? 'יוצר…' : 'המשך'}
    </button>
  )
}

export function OnboardingForm() {
  const [state, action] = useActionState<OnboardingState, FormData>(createBusiness, {
    error: null,
  })
  const [type, setType] = useState<string>('licensed')

  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="name" className="mb-1.5 block text-sm font-medium text-slate-700">
          שם העסק <span className="text-red-600">*</span>
        </label>
        <input id="name" name="name" required autoFocus className="field" />
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-slate-700">סוג העסק</legend>
        <div className="grid grid-cols-3 gap-2">
          {TYPES.map((t) => (
            <label
              key={t.value}
              className={`cursor-pointer rounded-lg border p-3 text-center transition-colors ${
                type === t.value
                  ? 'border-brand-600 bg-brand-50'
                  : 'border-slate-300 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name="business_type"
                value={t.value}
                checked={type === t.value}
                onChange={(e) => setType(e.target.value)}
                className="sr-only"
              />
              <div className="text-sm font-medium">{t.label}</div>
              <div className="text-xs text-slate-500">{t.hint}</div>
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="tax_id" className="mb-1.5 block text-sm font-medium text-slate-700">
          מספר עוסק / ח.פ <span className="text-red-600">*</span>
        </label>
        <input
          id="tax_id"
          name="tax_id"
          required
          inputMode="numeric"
          pattern="\d{8,9}"
          maxLength={9}
          className="field num"
          placeholder="123456789"
        />
      </div>

      <div>
        <label htmlFor="phone" className="mb-1.5 block text-sm font-medium text-slate-700">
          טלפון
        </label>
        <input id="phone" name="phone" type="tel" inputMode="tel" className="field num" />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="address" className="mb-1.5 block text-sm font-medium text-slate-700">
            כתובת
          </label>
          <input id="address" name="address" className="field" />
        </div>
        <div>
          <label htmlFor="city" className="mb-1.5 block text-sm font-medium text-slate-700">
            עיר
          </label>
          <input id="city" name="city" className="field" />
        </div>
      </div>

      {state.error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {state.error}
        </div>
      )}

      <SubmitButton />
    </form>
  )
}
