-- ============================================================
-- הצעות מחיר ומעקב סגירות
-- הצעה אינה מסמך חשבונאי, ולכן היא ניתנת לעריכה ולמחיקה
-- ואינה נכנסת למספור העוקב של המסמכים.
-- ============================================================

create type quote_status as enum (
  'draft',     -- טיוטה
  'sent',      -- נשלחה ללקוח
  'viewed',    -- הלקוח פתח
  'accepted',  -- אושרה
  'rejected',  -- נדחתה
  'expired'    -- פג תוקף
);

create table quotes (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references businesses(id) on delete cascade,
  customer_id    uuid references customers(id) on delete restrict,
  status         quote_status not null default 'draft',

  number         int,
  display_number text,

  title          text,
  issue_date     date not null default current_date,
  valid_until    date,

  currency       char(3) not null default 'ILS',
  subtotal       numeric(14,2) not null default 0,
  discount_amount numeric(14,2) not null default 0,
  vat_amount     numeric(14,2) not null default 0,
  total          numeric(14,2) not null default 0,

  terms          text,
  notes          text,

  -- מעקב סגירה
  sent_at        timestamptz,
  viewed_at      timestamptz,
  decided_at     timestamptz,   -- מתי אושרה/נדחתה
  rejection_reason text,
  -- המסמך שנוצר מההצעה כשנסגרה
  converted_doc_id uuid references documents(id) on delete set null,
  converted_at   timestamptz,

  pdf_url        text,
  created_by     uuid references auth.users(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  unique (business_id, number)
);

create index on quotes (business_id, issue_date desc);
create index on quotes (business_id, status);
create index on quotes (business_id, customer_id);

create table quote_lines (
  id           uuid primary key default gen_random_uuid(),
  quote_id     uuid not null references quotes(id) on delete cascade,
  line_no      int not null,
  item_id      uuid references items(id) on delete set null,
  description  text not null,
  quantity     numeric(14,3) not null default 1,
  unit_price   numeric(14,2) not null default 0,
  discount_pct numeric(5,2) not null default 0,
  vat_rate     numeric(5,2) not null default 18.00,
  line_total   numeric(14,2) not null default 0,
  unique (quote_id, line_no)
);

create index on quote_lines (quote_id);

create trigger t_quote_lines_calc
  before insert or update on quote_lines
  for each row execute function calc_line_total();

create trigger t_quotes_updated before update on quotes
  for each row execute function set_updated_at();

-- מספור להצעות: מונה נפרד, לא קשור למספור המסמכים החשבונאיים
create table quote_counters (
  business_id uuid not null references businesses(id) on delete cascade,
  year        int not null,
  last_number int not null default 0,
  primary key (business_id, year)
);

-- ------------------------------------------------------------
-- סכומי ההצעה מחושבים מהשורות, כמו במסמכים
-- ------------------------------------------------------------
create or replace function recalc_quote(p_quote_id uuid)
returns void language plpgsql as $$
declare v_sub numeric(14,2); v_vat numeric(14,2); v_disc numeric(14,2);
begin
  select coalesce(sum(line_total), 0),
         coalesce(sum(round(line_total * vat_rate / 100, 2)), 0)
    into v_sub, v_vat
    from quote_lines where quote_id = p_quote_id;

  select discount_amount into v_disc from quotes where id = p_quote_id;

  update quotes
     set subtotal = v_sub, vat_amount = v_vat,
         total = v_sub - coalesce(v_disc, 0) + v_vat
   where id = p_quote_id;
end $$;

create or replace function t_recalc_quote() returns trigger
language plpgsql as $$
begin
  perform recalc_quote(coalesce(new.quote_id, old.quote_id));
  return coalesce(new, old);
end $$;

create trigger t_quote_lines_recalc
  after insert or update or delete on quote_lines
  for each row execute function t_recalc_quote();

-- ------------------------------------------------------------
-- המרת הצעה מאושרת למסמך חשבונאי (טיוטה שממתינה להפקה)
-- ------------------------------------------------------------
create or replace function convert_quote_to_document(
  p_quote_id uuid,
  p_doc_type document_type default 'tax_invoice_receipt'
) returns documents
language plpgsql security definer set search_path = public
as $$
declare q quotes; d documents;
begin
  select * into q from quotes where id = p_quote_id for update;

  if q.id is null then
    raise exception 'הצעה לא נמצאה';
  end if;
  if q.converted_doc_id is not null then
    raise exception 'ההצעה כבר הומרה למסמך';
  end if;

  insert into documents (business_id, doc_type, status, customer_id,
                         issue_date, currency, discount_amount, notes, created_by)
  values (q.business_id, p_doc_type, 'draft', q.customer_id,
          current_date, q.currency, q.discount_amount, q.notes, auth.uid())
  returning * into d;

  insert into document_lines (document_id, line_no, item_id, description,
                              quantity, unit_price, discount_pct, vat_rate)
  select d.id, line_no, item_id, description,
         quantity, unit_price, discount_pct, vat_rate
    from quote_lines where quote_id = q.id order by line_no;

  update quotes
     set status = 'accepted',
         decided_at = coalesce(decided_at, now()),
         converted_doc_id = d.id,
         converted_at = now()
   where id = q.id;

  insert into audit_log (business_id, user_id, action, entity, entity_id, payload)
  values (q.business_id, auth.uid(), 'convert', 'quotes', q.id,
          jsonb_build_object('document_id', d.id));

  return d;
end $$;

-- ------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------
alter table quotes         enable row level security;
alter table quote_lines    enable row level security;
alter table quote_counters enable row level security;

create policy quotes_all on quotes
  for all using (is_member(business_id)) with check (is_member(business_id));

create policy quote_lines_all on quote_lines
  for all using (exists (
    select 1 from quotes q where q.id = quote_lines.quote_id and is_member(q.business_id)))
  with check (exists (
    select 1 from quotes q where q.id = quote_lines.quote_id and is_member(q.business_id)));

create policy quote_counters_select on quote_counters
  for select using (is_member(business_id));

-- ------------------------------------------------------------
-- סטטיסטיקות סגירה - הלב של "מעקב סגירות"
-- ------------------------------------------------------------
create or replace view v_conversion_stats as
  select
    business_id,
    date_trunc('month', issue_date)::date            as month,
    count(*)                                          as quotes_sent,
    count(*) filter (where status = 'accepted')       as quotes_won,
    count(*) filter (where status = 'rejected')       as quotes_lost,
    count(*) filter (where status in ('sent','viewed')) as quotes_open,
    sum(total)                                        as pipeline_value,
    sum(total) filter (where status = 'accepted')     as won_value,
    round(100.0 * count(*) filter (where status = 'accepted')
          / nullif(count(*) filter (where status in ('accepted','rejected')), 0), 1)
                                                      as win_rate_pct,
    avg(extract(epoch from (decided_at - sent_at)) / 86400)
      filter (where decided_at is not null)           as avg_days_to_close
  from quotes
  where status <> 'draft'
  group by 1, 2;
