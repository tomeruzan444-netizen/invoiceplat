-- ============================================================
-- Views לדשבורד וסטטיסטיקות
-- כולם מסננים מסמכים מבוטלים וטיוטות.
-- ============================================================

-- מסמכים חיים בלבד - הבסיס לכל חישוב
create or replace view v_active_documents as
  select * from documents
  where status = 'issued' and cancelled_at is null;

-- הכנסות לפי חודש
create or replace view v_revenue_monthly as
  select
    business_id,
    date_trunc('month', issue_date)::date as month,
    count(*)                              as doc_count,
    sum(subtotal - discount_amount)       as revenue_net,
    sum(vat_amount)                       as vat,
    sum(total)                            as revenue_gross
  from v_active_documents
  where doc_type in ('receipt','tax_invoice','tax_invoice_receipt')
  group by 1, 2;

-- הכנסות לפי יום (לגרף 30 יום אחרונים)
create or replace view v_revenue_daily as
  select
    business_id,
    issue_date                      as day,
    count(*)                        as doc_count,
    sum(total)                      as revenue_gross
  from v_active_documents
  where doc_type in ('receipt','tax_invoice','tax_invoice_receipt')
  group by 1, 2;

-- לקוחות מובילים
create or replace view v_top_customers as
  select
    d.business_id,
    d.customer_id,
    coalesce(c.name, d.customer_snapshot->>'name') as customer_name,
    count(*)                       as doc_count,
    sum(d.total)                   as total_revenue,
    max(d.issue_date)              as last_document_date,
    min(d.issue_date)              as first_document_date
  from v_active_documents d
  left join customers c on c.id = d.customer_id
  where d.doc_type in ('receipt','tax_invoice','tax_invoice_receipt')
  group by 1, 2, 3;

-- פילוח אמצעי תשלום
create or replace view v_payment_mix as
  select
    d.business_id,
    date_trunc('month', d.issue_date)::date as month,
    p.method,
    count(*)          as payment_count,
    sum(p.amount)     as amount
  from document_payments p
  join v_active_documents d on d.id = p.document_id
  group by 1, 2, 3;

-- ביצועי שליחה: כמה נשלח, כמה נצפה, לפי ערוץ
create or replace view v_send_performance as
  select
    business_id,
    channel,
    date_trunc('month', queued_at)::date as month,
    count(*)                                          as total,
    count(*) filter (where status = 'failed')         as failed,
    count(*) filter (where read_at is not null)       as read,
    count(*) filter (where delivered_at is not null)  as delivered,
    avg(extract(epoch from (sent_at - queued_at)))    as avg_latency_sec
  from document_sends
  group by 1, 2, 3;

-- ------------------------------------------------------------
-- סיכום לכותרת הדשבורד: תקופה נוכחית מול הקודמת באותו אורך
-- ------------------------------------------------------------
create or replace function dashboard_summary(
  p_business_id uuid,
  p_from        date,
  p_to          date
) returns table (
  revenue_gross      numeric,
  revenue_prev       numeric,
  doc_count          bigint,
  doc_count_prev     bigint,
  avg_doc_value      numeric,
  active_customers   bigint,
  new_customers      bigint
)
language sql stable
as $$
  with span as (
    select (p_to - p_from) + 1 as days
  ),
  cur as (
    select coalesce(sum(total),0) rev, count(*) cnt,
           count(distinct customer_id) customers
    from v_active_documents
    where business_id = p_business_id
      and issue_date between p_from and p_to
      and doc_type in ('receipt','tax_invoice','tax_invoice_receipt')
  ),
  prev as (
    select coalesce(sum(total),0) rev, count(*) cnt
    from v_active_documents, span
    where business_id = p_business_id
      and issue_date between p_from - span.days and p_from - 1
      and doc_type in ('receipt','tax_invoice','tax_invoice_receipt')
  ),
  newc as (
    select count(*) cnt from customers
    where business_id = p_business_id
      and created_at::date between p_from and p_to
  )
  select cur.rev, prev.rev, cur.cnt, prev.cnt,
         case when cur.cnt > 0 then round(cur.rev / cur.cnt, 2) else 0 end,
         cur.customers, newc.cnt
  from cur, prev, newc;
$$;
