-- ============================================================
-- תיקון: attach_owner קרס כשאין משתמש מחובר.
--
-- auth.uid() מחזיר null בכל הקשר שאינו בקשה מאומתת — סקריפט הקמה,
-- תהליך שרת, seed. הטריגר ניסה לכתוב null לעמודת user_id שהיא not null,
-- וכך יצירת עסק נכשלה לגמרי במקום פשוט לא לצרף בעלים.
-- ============================================================

create or replace function attach_owner()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  -- אין משתמש מחובר: העסק נוצר, החברות תיווצר בנפרד.
  if auth.uid() is null then
    return new;
  end if;

  insert into business_members (business_id, user_id, role)
  values (new.id, auth.uid(), 'owner')
  on conflict do nothing;

  return new;
end $$;
