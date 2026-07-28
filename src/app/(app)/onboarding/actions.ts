'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { isValidTaxId } from '@/lib/calc'

const BusinessSchema = z.object({
  name: z.string().trim().min(2, 'שם העסק קצר מדי'),
  tax_id: z
    .string()
    .trim()
    .regex(/^\d{8,9}$/, 'מספר עוסק/ח.פ חייב להכיל 8 או 9 ספרות'),
  business_type: z.enum(['exempt', 'licensed', 'company']),
  phone: z.string().trim().nullable(),
  address: z.string().trim().nullable(),
  city: z.string().trim().nullable(),
})

export type OnboardingState = { error: string | null }

export async function createBusiness(
  _prev: OnboardingState,
  formData: FormData
): Promise<OnboardingState> {
  const parsed = BusinessSchema.safeParse({
    name: formData.get('name'),
    tax_id: formData.get('tax_id'),
    business_type: formData.get('business_type'),
    phone: formData.get('phone') || null,
    address: formData.get('address') || null,
    city: formData.get('city') || null,
  })

  if (!parsed.success) {
    return { error: parsed.error.issues[0].message }
  }

  // ספרת ביקורת: תופסת שגיאות הקלדה שהאורך לבדו מפספס.
  // רק ל-9 ספרות — מספרי עוסק בני 8 ספרות אינם נושאים ספרת ביקורת.
  const taxId = parsed.data.tax_id
  if (taxId.length === 9 && !isValidTaxId(taxId)) {
    return { error: 'מספר העוסק/ח.פ אינו תקין. בדוק את הספרות.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('create_business', {
    p_name: parsed.data.name,
    p_tax_id: taxId,
    p_business_type: parsed.data.business_type,
    p_phone: parsed.data.phone,
    p_address: parsed.data.address,
    p_city: parsed.data.city,
  })

  if (error) return { error: error.message }

  revalidatePath('/', 'layout')
  redirect('/documents/new')
}
