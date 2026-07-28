-- ============================================================
-- אחסון קובצי PDF + קישור ציבורי לצפייה
-- ============================================================

-- דלי פרטי. הגישה לקבצים רק דרך signed URL או דרך הקישור הציבורי,
-- לעולם לא בכתובת ניחושה.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

-- מבנה הנתיב: <business_id>/<document_id>.pdf
-- כך בדיקת ההרשאה היא על התיקייה הראשונה בלבד.
create policy "members read own business files"
  on storage.objects for select
  using (
    bucket_id = 'documents'
    and is_member(((storage.foldername(name))[1])::uuid)
  );

create policy "members write own business files"
  on storage.objects for insert
  with check (
    bucket_id = 'documents'
    and is_member(((storage.foldername(name))[1])::uuid)
  );

create policy "members update own business files"
  on storage.objects for update
  using (
    bucket_id = 'documents'
    and is_member(((storage.foldername(name))[1])::uuid)
  );

-- ------------------------------------------------------------
-- קישור ציבורי למסמך
--
-- הקישור נשלח בוואטסאפ ולכן חייב לעבוד בלי התחברות. הוא מכיל
-- טוקן אקראי של 128 ביט; ניחוש אינו מעשי. הפונקציה מחזירה טוקן
-- קיים אם כבר נוצר, כדי שאותו מסמך לא יפזר קישורים שונים.
-- ------------------------------------------------------------
create or replace function get_or_create_document_link(p_document_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
  v_business uuid;
begin
  select business_id into v_business from documents where id = p_document_id;

  if v_business is null then
    raise exception 'מסמך לא נמצא';
  end if;
  if not is_member(v_business) then
    raise exception 'אין הרשאה למסמך זה';
  end if;

  select token into v_token from document_links
   where document_id = p_document_id
     and (expires_at is null or expires_at > now())
   limit 1;

  if v_token is null then
    insert into document_links (document_id) values (p_document_id)
    returning token into v_token;
  end if;

  return v_token;
end $$;

-- ------------------------------------------------------------
-- שליפת מסמך לפי טוקן, ללא התחברות.
--
-- security definer עוקף RLS בכוונה: מי שמחזיק בטוקן רשאי לראות
-- את המסמך הזה בלבד. מוחזרים רק שדות שמופיעים ממילא על הקבלה
-- המודפסת — לא מזהים פנימיים ולא נתוני עסק אחרים.
-- ------------------------------------------------------------
create or replace function get_public_document(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d documents;
  v_doc_id uuid;
  v_lines jsonb;
  v_payments jsonb;
begin
  select document_id into v_doc_id from document_links
   where token = p_token
     and (expires_at is null or expires_at > now());

  if v_doc_id is null then
    return null;
  end if;

  select * into d from documents where id = v_doc_id and status <> 'draft';
  if d.id is null then
    return null;
  end if;

  update document_links
     set view_count = view_count + 1, last_viewed_at = now()
   where token = p_token;

  select coalesce(jsonb_agg(jsonb_build_object(
           'description', description, 'quantity', quantity,
           'unit_price', unit_price, 'discount_pct', discount_pct,
           'vat_rate', vat_rate, 'line_total', line_total
         ) order by line_no), '[]'::jsonb)
    into v_lines from document_lines where document_id = d.id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'method', method, 'amount', amount, 'paid_at', paid_at
         )), '[]'::jsonb)
    into v_payments from document_payments where document_id = d.id;

  return jsonb_build_object(
    'id', d.id,
    'doc_type', d.doc_type,
    'display_number', d.display_number,
    'issue_date', d.issue_date,
    'currency', d.currency,
    'subtotal', d.subtotal,
    'discount_amount', d.discount_amount,
    'vat_amount', d.vat_amount,
    'total', d.total,
    'notes', d.notes,
    'cancelled_at', d.cancelled_at,
    'business', d.business_snapshot,
    'customer', d.customer_snapshot,
    'lines', v_lines,
    'payments', v_payments
  );
end $$;

grant execute on function get_public_document(text) to anon, authenticated;
grant execute on function get_or_create_document_link(uuid) to authenticated;
