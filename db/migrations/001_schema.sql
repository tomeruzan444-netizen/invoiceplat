-- ============================================================
-- מערכת הפקת קבלות וחשבוניות - סכימה ראשית
-- Postgres 15+ / Supabase
-- ============================================================

create extension if not exists "pgcrypto";
create extension if not exists "citext";

-- ------------------------------------------------------------
-- ENUMS
-- ------------------------------------------------------------

-- סוגי מסמכים לפי הוראות ניהול ספרים
create type document_type as enum (
  'receipt',            -- קבלה
  'tax_invoice',        -- חשבונית מס
  'tax_invoice_receipt',-- חשבונית מס קבלה
  'credit_note',        -- חשבונית זיכוי
  'proforma'            -- חשבונית עסקה / דרישת תשלום (לא מסמך מחייב)
);

create type document_status as enum (
  'draft',      -- טיוטה - ניתנת לעריכה, לא קיבלה מספר
  'issued',     -- הופקה - חתומה ובלתי ניתנת לשינוי
  'cancelled'   -- בוטלה (באמצעות מסמך זיכוי / ביטול)
);

create type payment_method as enum (
  'cash',           -- מזומן
  'check',          -- שיק
  'bank_transfer',  -- העברה בנקאית
  'credit_card',    -- כרטיס אשראי
  'bit',            -- ביט
  'paybox',
  'other'
);

create type business_role as enum ('owner', 'accountant', 'member');

create type send_channel as enum ('email', 'whatsapp', 'link', 'manual');

create type send_status as enum ('queued', 'sent', 'delivered', 'read', 'failed');

-- ------------------------------------------------------------
-- עסקים (tenant) + משתמשים
-- ------------------------------------------------------------

create table businesses (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  legal_name        text,
  -- ח.פ / מספר עוסק. 9 ספרות.
  tax_id            text not null,
  business_type     text not null default 'licensed'
                      check (business_type in ('exempt','licensed','company')),
                      -- exempt=עוסק פטור, licensed=עוסק מורשה, company=חברה
  address           text,
  city              text,
  postal_code       text,
  phone             text,
  email             citext,
  website           text,
  logo_url          text,

  -- הגדרות מס
  default_vat_rate  numeric(5,2) not null default 18.00,
  currency          char(3) not null default 'ILS',

  -- חשבוניות ישראל (הקצאת מספר מרשות המסים)
  allocation_enabled     boolean not null default false,
  allocation_threshold   numeric(14,2),  -- סף חיוב נוכחי, לפני מע"מ

  -- העדפות מיתוג למסמך
  brand_color       text default '#0F172A',
  invoice_footer    text,

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint tax_id_format check (tax_id ~ '^[0-9]{8,9}$')
);

create table business_members (
  business_id  uuid not null references businesses(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  role         business_role not null default 'member',
  created_at   timestamptz not null default now(),
  primary key (business_id, user_id)
);

create index on business_members (user_id);

-- ------------------------------------------------------------
-- לקוחות
-- ------------------------------------------------------------

create table customers (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references businesses(id) on delete cascade,
  name         text not null,
  tax_id       text,          -- ח.פ/ת.ז - חובה לחשבונית מס מעל סף מסוים
  email        citext,
  phone        text,          -- E.164 מנורמל, לשליחה בוואטסאפ
  address      text,
  city         text,
  postal_code  text,
  notes        text,
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index on customers (business_id) where archived_at is null;
create index on customers (business_id, lower(name));
create index on customers (business_id, phone);
create index on customers (business_id, email);

-- קטלוג פריטים/שירותים לשימוש חוזר (autocomplete בהפקה)
create table items (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references businesses(id) on delete cascade,
  name         text not null,
  description  text,
  unit_price   numeric(14,2) not null default 0,
  vat_rate     numeric(5,2),   -- null = ברירת המחדל של העסק
  unit         text default 'יח׳',
  archived_at  timestamptz,
  created_at   timestamptz not null default now()
);

create index on items (business_id) where archived_at is null;

-- ------------------------------------------------------------
-- מונה מספור עוקב - טבלה נפרדת לנעילה אטומית
-- מספר לכל (עסק, סוג מסמך, שנה)
-- ------------------------------------------------------------

create table document_counters (
  business_id  uuid not null references businesses(id) on delete cascade,
  doc_type     document_type not null,
  year         int not null,
  last_number  int not null default 0,
  primary key (business_id, doc_type, year)
);

-- ------------------------------------------------------------
-- מסמכים
-- ------------------------------------------------------------

create table documents (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references businesses(id) on delete cascade,
  doc_type       document_type not null,
  status         document_status not null default 'draft',

  -- מספור: מוקצה רק ברגע ההפקה (issue), null בטיוטה
  number         int,
  display_number text,          -- לדוגמה "2026-00042"

  customer_id    uuid references customers(id) on delete restrict,
  -- snapshot של פרטי הלקוח בזמן ההפקה. מסמך חייב לשקף את המציאות
  -- שהייתה בעת ההפקה גם אם הלקוח שונה/נמחק אחר כך.
  customer_snapshot jsonb,
  business_snapshot jsonb,

  issue_date     date not null default current_date,
  due_date       date,

  currency       char(3) not null default 'ILS',
  -- שער חליפין מול השקל אם המסמך במטבע זר
  exchange_rate  numeric(14,6) not null default 1,

  subtotal       numeric(14,2) not null default 0,  -- לפני מע"מ
  discount_amount numeric(14,2) not null default 0,
  vat_amount     numeric(14,2) not null default 0,
  total          numeric(14,2) not null default 0,  -- כולל מע"מ

  notes          text,

  -- חשבוניות ישראל
  allocation_number  text,
  allocation_status  text check (allocation_status in
                       ('not_required','pending','approved','rejected')),
  allocation_error   text,

  -- ביטול
  cancelled_at        timestamptz,
  cancelled_reason    text,
  cancelling_doc_id   uuid references documents(id),
  -- למסמך זיכוי: על איזה מסמך הוא מזכה
  related_doc_id      uuid references documents(id),

  pdf_url        text,
  -- כל הפקה חוזרת של PDF אחרי הראשונה מסומנת "העתק נאמן למקור"
  print_count    int not null default 0,

  issued_at      timestamptz,
  issued_by      uuid references auth.users(id),
  created_by     uuid references auth.users(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  -- מספור עוקב ורציף לכל עסק/סוג/שנה
  constraint documents_number_unique
    unique (business_id, doc_type, number),
  constraint issued_has_number
    check (status = 'draft' or number is not null)
);

create index on documents (business_id, issue_date desc);
create index on documents (business_id, status);
create index on documents (business_id, customer_id);
create index on documents (business_id, doc_type, number desc);

create table document_lines (
  id           uuid primary key default gen_random_uuid(),
  document_id  uuid not null references documents(id) on delete cascade,
  line_no      int not null,
  item_id      uuid references items(id) on delete set null,
  description  text not null,
  quantity     numeric(14,3) not null default 1,
  unit_price   numeric(14,2) not null default 0,
  discount_pct numeric(5,2) not null default 0,
  vat_rate     numeric(5,2) not null default 18.00,
  line_total   numeric(14,2) not null default 0,  -- לפני מע"מ, אחרי הנחה
  unique (document_id, line_no)
);

create index on document_lines (document_id);

-- תשלומים שהתקבלו (רלוונטי לקבלה / חשבונית מס קבלה)
create table document_payments (
  id           uuid primary key default gen_random_uuid(),
  document_id  uuid not null references documents(id) on delete cascade,
  method       payment_method not null,
  amount       numeric(14,2) not null,
  paid_at      date not null default current_date,
  -- פרטים ספציפיים לאמצעי: מס' שיק, בנק, סניף, 4 ספרות אשראי וכו'
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);

create index on document_payments (document_id);

-- ------------------------------------------------------------
-- לוג שליחות - מייל / וואטסאפ
-- ------------------------------------------------------------

create table document_sends (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references businesses(id) on delete cascade,
  document_id   uuid not null references documents(id) on delete cascade,
  channel       send_channel not null,
  recipient     text not null,        -- כתובת מייל או טלפון E.164
  status        send_status not null default 'queued',
  provider      text,                 -- resend / whatsapp_cloud / ...
  provider_id   text,                 -- message id לצורך webhooks
  error         text,
  attempts      int not null default 0,
  queued_at     timestamptz not null default now(),
  sent_at       timestamptz,
  delivered_at  timestamptz,
  read_at       timestamptz
);

create index on document_sends (document_id);
create index on document_sends (business_id, queued_at desc);
create index on document_sends (provider, provider_id);
create index on document_sends (status) where status in ('queued','failed');

-- קישור ציבורי לצפייה בקבלה (מה שנשלח בוואטסאפ)
create table document_links (
  token        text primary key default encode(gen_random_bytes(16), 'hex'),
  document_id  uuid not null references documents(id) on delete cascade,
  expires_at   timestamptz,
  view_count   int not null default 0,
  last_viewed_at timestamptz,
  created_at   timestamptz not null default now()
);

create index on document_links (document_id);

-- ------------------------------------------------------------
-- יומן ביקורת - נדרש בהוראות ניהול ספרים
-- ------------------------------------------------------------

create table audit_log (
  id           bigserial primary key,
  business_id  uuid references businesses(id) on delete cascade,
  user_id      uuid references auth.users(id),
  action       text not null,     -- issue / cancel / send / update / delete
  entity       text not null,     -- documents / customers / ...
  entity_id    uuid,
  payload      jsonb,
  ip           inet,
  created_at   timestamptz not null default now()
);

create index on audit_log (business_id, created_at desc);
create index on audit_log (entity, entity_id);

-- ------------------------------------------------------------
-- updated_at אוטומטי
-- ------------------------------------------------------------

create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger t_businesses_updated before update on businesses
  for each row execute function set_updated_at();
create trigger t_customers_updated before update on customers
  for each row execute function set_updated_at();
create trigger t_documents_updated before update on documents
  for each row execute function set_updated_at();
