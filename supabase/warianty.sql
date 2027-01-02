-- Warianty w sklepiku (migracja oferty_gatunek_id, wykonana 2027-01-02)
alter table public.oferty add column gatunek_id bigint references public.gatunki(id) on delete set null;

-- Dopasowanie po samych słowach nazwy ("GRIFFIN - S" = GRIFFIN + S); przy dwóch wierszach wygrywa ten bez "(DLC)"
with g as (
  select id, wariant, (select string_agg(w, ' ' order by w) from regexp_split_to_table(upper(replace(gatunek || ' ' || wariant, '(DLC)', '')), '[^A-Z0-9]+') w where w <> '') as klucz
  from public.gatunki
), o as (
  select id, (select string_agg(w, ' ' order by w) from regexp_split_to_table(upper(replace(dinek, '(DLC)', '')), '[^A-Z0-9]+') w where w <> '') as klucz
  from public.oferty
)
update public.oferty t set gatunek_id = (
  select g.id from o join g using (klucz) where o.id = t.id order by (g.wariant = '(DLC)'), g.id limit 1
);

-- Sklepik (bez logowania) czyta ze słownika tylko nazwę, wariant i cenę bazową
grant select (id, gatunek, wariant, cena_bazowa) on public.gatunki to anon;
create policy "gatunki: odczyt dla sklepiku" on public.gatunki for select to anon using (true);
