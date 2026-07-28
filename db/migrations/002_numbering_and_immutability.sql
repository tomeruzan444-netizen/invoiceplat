-- ============================================================
-- מספור עוקב + חסימת שינוי מסמך שהופק
-- זה הלב הרגולטורי של המערכת. אין דרך לעקוף אותו מהאפליקציה.
-- ============================================================

-- ------------------------------------------------------------
-- הקצאת מספר עוקב באופן אטומי.
-- הנעילה על שורת המונה מבטיחה שאין כפילויות ואין "חורים"
-- גם אם שני משתמשים מפיקים בו-זמנית.
-- ------------------------------------------------------------
create or replace function next_document_number(
  p_business_id uuid,
  p_doc_type    document_type,
  p_year        int
) returns int
language plpgsql as $$
declare
  v_number int;
begin
  insert into document_counters (business_id, doc_type, year, last_number)
  values (p_business_id, p_doc_type, p_year, 1)
  on conflict (business_id, doc_type, year)
  do update set last_number = document_counters.last_number + 1
  returning last_number into v_number;

  return v_number;
end $$;

-- ------------------------------------------------------------
-- הפקת מסמך: draft -> issued
-- מחשב סכומים מהשורות, מקצה מספר, מקפיא snapshot של הצדדים.
-- ------------------------------------------------------------
create or replace function issue_document(p_document_id uuid)
returns documents
language plpgsql
security definer
set search_path = public
as $$
declare
  d           documents;
  b           businesses;
  c           customers;
  v_year      int;
  v_number    int;
  v_subtotal  numeric(14,2);
  v_vat       numeric(14,2);
  v_paid      numeric(14,2);
begin
  select * into d from documents where id = p_document_id for update;

  if d.id is null then
    raise exception 'מסמך לא נמצא';
  end if;
  if d.status <> 'draft' then
    raise exception 'ניתן להפיק רק טיוטה (סטטוס נוכחי: %)', d.status;
  end if;
  if not exists (select 1 from document_lines where document_id = d.id) then
    raise exception 'לא ניתן להפיק מסמך ללא שורות';
  end if;

  select * into b from businesses where id = d.business_id;
  select * into c from customers  where id = d.customer_id;

  -- חשבונית מס מחייבת פרטי לקוח מזוהים
  if d.doc_type in ('tax_invoice','tax_invoice_receipt','credit_note') then
    if c.id is null then
      raise exception 'חשבונית מס מחייבת לקוח';
    end if;
  end if;

  -- חישוב סכומים מהשורות. מקור האמת הוא השורות, לא הקלט מהלקוח.
  select
    coalesce(sum(line_total), 0),
    coalesce(sum(round(line_total * vat_rate / 100, 2)), 0)
  into v_subtotal, v_vat
  from document_lines where document_id = d.id;

  -- קבלה חייבת פירוט תשלומים שמסתכם לסכום המסמך
  if d.doc_type in ('receipt','tax_invoice_receipt') then
    select coalesce(sum(amount), 0) into v_paid
      from document_payments where document_id = d.id;
    if v_paid <= 0 then
      raise exception 'קבלה מחייבת רישום תשלום';
    end if;
    if round(v_paid, 2) <> round(v_subtotal - d.discount_amount + v_vat, 2) then
      raise exception 'סכום התשלומים (%) אינו תואם את סכום המסמך (%)',
        v_paid, round(v_subtotal - d.discount_amount + v_vat, 2);
    end if;
  end if;

  v_year := extract(year from d.issue_date)::int;
  v_number := next_document_number(d.business_id, d.doc_type, v_year);

  update documents set
    status         = 'issued',
    number         = v_number,
    display_number = v_year || '-' || lpad(v_number::text, 5, '0'),
    subtotal       = v_subtotal,
    vat_amount     = v_vat,
    total          = v_subtotal - d.discount_amount + v_vat,
    customer_snapshot = to_jsonb(c) - 'created_at' - 'updated_at',
    business_snapshot = jsonb_build_object(
      'name', b.name, 'legal_name', b.legal_name, 'tax_id', b.tax_id,
      'business_type', b.business_type, 'address', b.address,
      'city', b.city, 'phone', b.phone, 'email', b.email,
      'logo_url', b.logo_url
    ),
    issued_at = now(),
    issued_by = auth.uid(),
    allocation_status = case
      when d.doc_type in ('tax_invoice','tax_invoice_receipt','credit_note')
           and b.allocation_enabled
           and (v_subtotal - d.discount_amount) >= coalesce(b.allocation_threshold, 1e12)
      then 'pending' else 'not_required' end
  where id = d.id
  returning * into d;

  insert into audit_log (business_id, user_id, action, entity, entity_id, payload)
  values (d.business_id, auth.uid(), 'issue', 'documents', d.id,
          jsonb_build_object('number', d.display_number, 'total', d.total));

  return d;
end $$;

-- ------------------------------------------------------------
-- ביטול מסמך שהופק.
-- לא מוחקים ולא משנים - מסמנים כמבוטל ומתעדים סיבה.
-- לחשבונית מס יש להפיק בנוסף חשבונית זיכוי.
-- ------------------------------------------------------------
create or replace function cancel_document(
  p_document_id uuid,
  p_reason      text
) returns documents
language plpgsql
security definer
set search_path = public
as $$
declare d documents;
begin
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'חובה לציין סיבת ביטול';
  end if;

  update documents set
    status = 'cancelled',
    cancelled_at = now(),
    cancelled_reason = p_reason
  where id = p_document_id and status = 'issued'
  returning * into d;

  if d.id is null then
    raise exception 'ניתן לבטל רק מסמך שהופק';
  end if;

  insert into audit_log (business_id, user_id, action, entity, entity_id, payload)
  values (d.business_id, auth.uid(), 'cancel', 'documents', d.id,
          jsonb_build_object('reason', p_reason));

  return d;
end $$;

-- ------------------------------------------------------------
-- אי-שינוי: מסמך שהופק נעול.
-- מותר לעדכן רק שדות תפעוליים שאינם משנים את תוכן המסמך.
-- ------------------------------------------------------------
create or replace function enforce_document_immutability()
returns trigger language plpgsql as $$
begin
  if old.status = 'draft' then
    return new;
  end if;

  -- השוואה: מאפסים את השדות שמותר לשנות ובודקים שהשאר זהה
  if to_jsonb(new) - 'pdf_url' - 'print_count' - 'updated_at'
     - 'status' - 'cancelled_at' - 'cancelled_reason' - 'cancelling_doc_id'
     - 'allocation_number' - 'allocation_status' - 'allocation_error'
     is distinct from
     to_jsonb(old) - 'pdf_url' - 'print_count' - 'updated_at'
     - 'status' - 'cancelled_at' - 'cancelled_reason' - 'cancelling_doc_id'
     - 'allocation_number' - 'allocation_status' - 'allocation_error'
  then
    raise exception 'לא ניתן לשנות מסמך שהופק (%). יש לבטלו ולהפיק מסמך חדש.',
      old.display_number;
  end if;

  -- מעבר סטטוס חוקי בלבד
  if new.status <> old.status and not (old.status = 'issued' and new.status = 'cancelled') then
    raise exception 'מעבר סטטוס לא חוקי: % -> %', old.status, new.status;
  end if;

  return new;
end $$;

create trigger t_documents_immutable
  before update on documents
  for each row execute function enforce_document_immutability();

-- מסמך שהופק לא נמחק לעולם
create or replace function block_issued_delete()
returns trigger language plpgsql as $$
begin
  raise exception 'לא ניתן למחוק מסמך שהופק. יש להשתמש בביטול.';
end $$;

create trigger t_documents_no_delete
  before delete on documents
  for each row when (old.status <> 'draft')
  execute function block_issued_delete();

-- שורות ותשלומים ננעלים יחד עם המסמך
create or replace function block_locked_children()
returns trigger language plpgsql as $$
declare v_status document_status;
begin
  select status into v_status from documents
   where id = coalesce(new.document_id, old.document_id);
  if v_status is distinct from 'draft' then
    raise exception 'לא ניתן לשנות שורות/תשלומים במסמך שהופק';
  end if;
  return coalesce(new, old);
end $$;

create trigger t_lines_locked
  before insert or update or delete on document_lines
  for each row execute function block_locked_children();

create trigger t_payments_locked
  before insert or update or delete on document_payments
  for each row execute function block_locked_children();

-- ------------------------------------------------------------
-- חישוב line_total אוטומטי - לא סומכים על הקלט
-- ------------------------------------------------------------
create or replace function calc_line_total()
returns trigger language plpgsql as $$
begin
  new.line_total := round(
    new.quantity * new.unit_price * (1 - new.discount_pct / 100), 2);
  return new;
end $$;

create trigger t_lines_calc
  before insert or update on document_lines
  for each row execute function calc_line_total();
