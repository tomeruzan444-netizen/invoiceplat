-- ============================================================
-- הקמת עסק חדש בפעולה אטומית אחת.
--
-- למה לא insert רגיל מהלקוח: מדיניות ה-SELECT על businesses דורשת
-- חברות בעסק, אבל החברות נוצרת רק בטריגר AFTER INSERT — כלומר
-- אחרי שה-RETURNING כבר הוערך. התוצאה היא מרוץ שברירי שתלוי
-- בסדר הפנימי של Postgres. פונקציה security definer עוקפת את זה
-- ומבטיחה שהעסק והחברות נוצרים יחד או בכלל לא.
-- ============================================================

create or replace function create_business(
  p_name          text,
  p_tax_id        text,
  p_business_type text default 'licensed',
  p_phone         text default null,
  p_address       text default null,
  p_city          text default null
) returns businesses
language plpgsql
security definer
set search_path = public
as $$
declare
  b businesses;
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'נדרשת התחברות';
  end if;

  if coalesce(trim(p_name), '') = '' then
    raise exception 'חובה שם עסק';
  end if;

  if p_tax_id !~ '^[0-9]{8,9}$' then
    raise exception 'מספר עוסק/ח.פ חייב להכיל 8 או 9 ספרות';
  end if;

  if p_business_type not in ('exempt', 'licensed', 'company') then
    raise exception 'סוג עסק לא תקין';
  end if;

  insert into businesses (name, tax_id, business_type, phone, address, city,
                          -- עוסק פטור אינו מחייב מע"מ
                          default_vat_rate)
  values (trim(p_name), p_tax_id, p_business_type, p_phone, p_address, p_city,
          case when p_business_type = 'exempt' then 0 else 18 end)
  returning * into b;

  insert into business_members (business_id, user_id, role)
  values (b.id, v_user, 'owner')
  on conflict do nothing;

  insert into audit_log (business_id, user_id, action, entity, entity_id, payload)
  values (b.id, v_user, 'create', 'businesses', b.id,
          jsonb_build_object('name', b.name));

  return b;
end $$;

revoke all on function create_business(text, text, text, text, text, text) from public;
grant execute on function create_business(text, text, text, text, text, text) to authenticated;
