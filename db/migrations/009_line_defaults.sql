-- ============================================================
-- הגנה מפני null בשדות מספריים של שורות.
--
-- בהוספה מרובה, PostgREST בונה רשימת עמודות אחת לכל השורות:
-- שדה שהושמט בשורה אחת נשלח כ-null מפורש ולא נופל לברירת המחדל.
-- התוצאה היא כשל not-null על הוספה שנראית תקינה לחלוטין.
--
-- הטריגר רץ BEFORE, כלומר לפני בדיקת האילוצים, ולכן מספיק
-- לנרמל כאן במקום לדרוש מכל קורא לשלוח את כל השדות.
-- ============================================================

create or replace function calc_line_total()
returns trigger language plpgsql as $$
begin
  new.quantity     := coalesce(new.quantity, 1);
  new.unit_price   := coalesce(new.unit_price, 0);
  new.discount_pct := coalesce(new.discount_pct, 0);
  new.vat_rate     := coalesce(new.vat_rate, 18);

  new.line_total := round(
    new.quantity * new.unit_price * (1 - new.discount_pct / 100), 2);

  return new;
end $$;
