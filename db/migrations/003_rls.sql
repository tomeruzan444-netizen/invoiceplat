-- ============================================================
-- Row Level Security - בידוד מלא בין עסקים
-- ברירת המחדל: אין גישה. כל גישה מפורשת דרך חברות בעסק.
-- ============================================================

create or replace function is_member(p_business_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from business_members
    where business_id = p_business_id and user_id = auth.uid()
  );
$$;

create or replace function is_owner(p_business_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from business_members
    where business_id = p_business_id and user_id = auth.uid()
      and role = 'owner'
  );
$$;

alter table businesses        enable row level security;
alter table business_members  enable row level security;
alter table customers         enable row level security;
alter table items             enable row level security;
alter table documents         enable row level security;
alter table document_lines    enable row level security;
alter table document_payments enable row level security;
alter table document_sends    enable row level security;
alter table document_links    enable row level security;
alter table document_counters enable row level security;
alter table audit_log         enable row level security;

-- עסקים
create policy businesses_select on businesses
  for select using (is_member(id));
create policy businesses_update on businesses
  for update using (is_owner(id));
create policy businesses_insert on businesses
  for insert with check (true);   -- יצירת עסק חדש; החברות נוצרת ב-trigger

-- חברות: כל חבר רואה את הצוות, רק owner משנה
create policy members_select on business_members
  for select using (is_member(business_id));
create policy members_write on business_members
  for all using (is_owner(business_id)) with check (is_owner(business_id));

-- לקוחות / פריטים
create policy customers_all on customers
  for all using (is_member(business_id)) with check (is_member(business_id));
create policy items_all on items
  for all using (is_member(business_id)) with check (is_member(business_id));

-- מסמכים
create policy documents_all on documents
  for all using (is_member(business_id)) with check (is_member(business_id));

create policy lines_all on document_lines
  for all using (exists (
    select 1 from documents d
    where d.id = document_lines.document_id and is_member(d.business_id)))
  with check (exists (
    select 1 from documents d
    where d.id = document_lines.document_id and is_member(d.business_id)));

create policy payments_all on document_payments
  for all using (exists (
    select 1 from documents d
    where d.id = document_payments.document_id and is_member(d.business_id)))
  with check (exists (
    select 1 from documents d
    where d.id = document_payments.document_id and is_member(d.business_id)));

create policy sends_all on document_sends
  for all using (is_member(business_id)) with check (is_member(business_id));

create policy links_all on document_links
  for all using (exists (
    select 1 from documents d
    where d.id = document_links.document_id and is_member(d.business_id)))
  with check (exists (
    select 1 from documents d
    where d.id = document_links.document_id and is_member(d.business_id)));

-- מונים: קריאה בלבד ללקוח. הכתיבה רק דרך next_document_number.
create policy counters_select on document_counters
  for select using (is_member(business_id));

-- יומן ביקורת: קריאה בלבד, אין עריכה ואין מחיקה מאף אחד
create policy audit_select on audit_log
  for select using (is_member(business_id));

-- ------------------------------------------------------------
-- יוצר העסק הופך אוטומטית ל-owner
-- ------------------------------------------------------------
create or replace function attach_owner()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  insert into business_members (business_id, user_id, role)
  values (new.id, auth.uid(), 'owner')
  on conflict do nothing;
  return new;
end $$;

create trigger t_business_owner after insert on businesses
  for each row execute function attach_owner();
