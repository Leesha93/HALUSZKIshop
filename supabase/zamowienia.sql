-- Zamówienia z koszyka. Zapisuje je tylko funkcja `zamowienie`; tribe ma odczyt.
create table public.zamowienia (
    id bigint generated always as identity primary key,
    nick text not null check (char_length(nick) between 2 and 32),
    pozycje jsonb not null,
    suma_min integer not null,
    suma_max integer not null,
    status text not null default 'nowe' check (status in ('nowe', 'zrealizowane')),
    utworzono timestamptz not null default now(),
    zrealizowano timestamptz,
    zrealizowal text,
    ip_skrot text,
    odcisk text not null
);
alter table public.zamowienia enable row level security;
revoke all on public.zamowienia from anon, authenticated;
grant select on public.zamowienia to authenticated;
create policy "zamowienia: odczyt dla tribu" on public.zamowienia for select to authenticated
    using ((select private.moja_rola()) is not null);

-- Limity i zapis w jednej transakcji, żeby równoległe żądania ich nie obeszły.
create function public.dodaj_zamowienie(p_nick text, p_pozycje jsonb, p_suma_min integer, p_suma_max integer, p_ip text, p_odcisk text)
returns table (numer bigint, blad text, powtorka boolean)
language plpgsql security invoker set search_path = '' as $$
declare v_id bigint;
begin
    perform pg_advisory_xact_lock(hashtext('dodaj_zamowienie'));
    delete from public.zamowienia z where z.status = 'nowe' and z.utworzono < now() - interval '14 days';
    select z.id into v_id from public.zamowienia z where z.odcisk = p_odcisk and z.utworzono > now() - interval '10 minutes' limit 1;
    if v_id is not null then return query select v_id, null::text, true; return; end if;
    if exists (select 1 from public.zamowienia z where z.ip_skrot = p_ip and z.utworzono > now() - interval '2 minutes') then
        return query select null::bigint, 'za_szybko'::text, false; return;
    end if;
    if (select count(*) from public.zamowienia z where z.ip_skrot = p_ip and z.utworzono > now() - interval '1 day') >= 5
       or (select count(*) from public.zamowienia z where z.utworzono > now() - interval '1 day') >= 30 then
        return query select null::bigint, 'limit'::text, false; return;
    end if;
    insert into public.zamowienia (nick, pozycje, suma_min, suma_max, ip_skrot, odcisk)
    values (p_nick, p_pozycje, p_suma_min, p_suma_max, p_ip, p_odcisk) returning id into v_id;
    return query select v_id, null::text, false;
end $$;
revoke all on function public.dodaj_zamowienie from public, anon, authenticated;
grant execute on function public.dodaj_zamowienie to service_role;

grant select on public.oferty, public.gatunki, public.czlonkowie to service_role;
grant select, insert, update, delete on public.zamowienia to service_role;

-- „Moje zamówienia”: skrót prywatnego kodu klienta (sam kod zostaje w jego przeglądarce).
alter table public.zamowienia add column kod_skrot text;
create index zamowienia_kod_skrot on public.zamowienia (kod_skrot) where kod_skrot is not null;
