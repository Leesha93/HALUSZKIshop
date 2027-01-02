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

-- Ręczna zmiana statusu i ręczne dodawanie zamówień w Strefie tribu (Transakcje).
-- Obie funkcje same sprawdzają, że woła je aktywny członek tribu; bot nic przy nich nie wysyła.
-- Znacznik pozycje[0].reczne = kto ostatnio ruszał wpis ręcznie; takie wpisy nie kasują się po 14 dniach.
create function public.ustaw_status(p_id bigint, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_nick text; v_z public.zamowienia; v_stan text; v_first jsonb;
begin
    select c.nick into v_nick from auth.identities i join public.czlonkowie c on c.discord_id = i.provider_id
        where i.user_id = auth.uid() and i.provider = 'discord' and c.aktywny;
    if v_nick is null then raise exception 'Tylko dla tribu.'; end if;
    if p_status is null or p_status not in ('nowe', 'przygotowane', 'zrealizowane', 'anulowane') then
        raise exception 'Nieznany status.';
    end if;
    select * into v_z from public.zamowienia z where z.id = p_id for update;
    if not found then raise exception 'Tego zamówienia już nie ma.'; end if;
    v_first := v_z.pozycje->0;
    v_stan := case when v_z.status = 'zrealizowane' then 'zrealizowane'
        when v_first ? 'anulowal' then 'anulowane'
        when v_first ? 'przygotowal' then 'przygotowane' else 'nowe' end;
    if v_stan = p_status then return; end if;

    v_first := (v_first - 'anulowal') || jsonb_build_object('reczne', v_nick);
    if p_status = 'nowe' then v_first := v_first - 'przygotowal';
    elsif p_status = 'przygotowane' then v_first := v_first || jsonb_build_object('przygotowal', v_nick);
    elsif p_status = 'anulowane' then v_first := v_first || jsonb_build_object('anulowal', v_nick);
    end if;

    update public.zamowienia set
        pozycje = jsonb_set(pozycje, '{0}', v_first),
        status = case when p_status = 'zrealizowane' then 'zrealizowane' else 'nowe' end,
        zrealizowano = case when p_status = 'zrealizowane' then now() end,
        zrealizowal = case when p_status = 'zrealizowane' then v_nick end,
        -- jak przy anulowaniu z bota: klient może od razu zamówić to samo jeszcze raz
        odcisk = case when p_status = 'anulowane' then 'anulowane:' || id else odcisk end
    where id = p_id;
end $$;

create function public.dodaj_zamowienie_reczne(p_nick text, p_pozycje jsonb, p_data date, p_status text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
    v_nick text; v_klient text := btrim(coalesce(p_nick, '')); v_p jsonb; v_o public.oferty;
    v_pozycje jsonb := '[]'; v_suma bigint := 0; v_dino text; v_ile integer; v_cena integer;
    v_dzis date := (now() at time zone 'Europe/Warsaw')::date; v_kiedy timestamptz; v_id bigint;
begin
    select c.nick into v_nick from auth.identities i join public.czlonkowie c on c.discord_id = i.provider_id
        where i.user_id = auth.uid() and i.provider = 'discord' and c.aktywny;
    if v_nick is null then raise exception 'Tylko dla tribu.'; end if;
    if char_length(v_klient) not between 2 and 32 then raise exception 'Nick musi mieć od 2 do 32 znaków.'; end if;
    if p_status is null or p_status not in ('nowe', 'przygotowane', 'zrealizowane', 'anulowane') then
        raise exception 'Nieznany status.';
    end if;
    if p_data is null or p_data > v_dzis or p_data < date '2025-01-01' then raise exception 'Zła data.'; end if;
    if jsonb_typeof(p_pozycje) is distinct from 'array' or jsonb_array_length(p_pozycje) not between 1 and 20 then
        raise exception 'Zamówienie musi mieć od 1 do 20 pozycji.';
    end if;

    for v_p in select * from jsonb_array_elements(p_pozycje) loop
        v_dino := btrim(coalesce(v_p->>'dino', ''));
        v_ile := (v_p->>'ile')::integer;
        v_cena := (v_p->>'cena')::integer;
        if char_length(v_dino) not between 1 and 200 or v_ile is null or v_ile not between 1 and 100
           or v_cena is null or v_cena not between 0 and 10000000 then
            raise exception 'Sprawdź dino, ilość i cenę w każdej pozycji.';
        end if;
        v_o := null;
        if v_p->>'oferta_id' is not null then
            select * into v_o from public.oferty o where o.id = (v_p->>'oferta_id')::bigint;
        end if;
        v_pozycje := v_pozycje || jsonb_build_array(
            jsonb_build_object('dino', v_dino, 'ile', v_ile, 'min', v_cena, 'max', v_cena, 'z_oferty', v_o.id is not null)
            || case when v_o.id is null then '{}'::jsonb else jsonb_build_object(
                'oferta_id', v_o.id, 'lvl', v_o.lvl, 'kastrat', coalesce(v_o.kastrat, false),
                'mut', jsonb_build_object('HP', v_o.mut_hp, 'STAM', v_o.mut_stam, 'WH', v_o.mut_wh,
                    'DMG', v_o.mut_dmg, 'OX', v_o.mut_ox, 'FOOD', v_o.mut_food)) end);
        v_suma := v_suma + v_cena::bigint * v_ile;
    end loop;

    v_pozycje := jsonb_set(v_pozycje, '{0}', (v_pozycje->0) || jsonb_build_object('reczne', v_nick)
        || case p_status when 'przygotowane' then jsonb_build_object('przygotowal', v_nick)
                         when 'anulowane' then jsonb_build_object('anulowal', v_nick)
                         else '{}'::jsonb end);
    -- wpis z wcześniejszego dnia dostaje umowną godzinę 12:00
    v_kiedy := case when p_data = v_dzis then now() else (p_data + time '12:00') at time zone 'Europe/Warsaw' end;

    insert into public.zamowienia (nick, pozycje, suma_min, suma_max, status, utworzono, zrealizowano, zrealizowal, odcisk)
    values (v_klient, v_pozycje, v_suma, v_suma,
        case when p_status = 'zrealizowane' then 'zrealizowane' else 'nowe' end, v_kiedy,
        case when p_status = 'zrealizowane' then v_kiedy end,
        case when p_status = 'zrealizowane' then v_nick end,
        'reczne-' || gen_random_uuid())
    returning id into v_id;
    return v_id;
end $$;

revoke all on function public.ustaw_status(bigint, text) from public, anon;
revoke all on function public.dodaj_zamowienie_reczne(text, jsonb, date, text) from public, anon;
grant execute on function public.ustaw_status(bigint, text) to authenticated;
grant execute on function public.dodaj_zamowienie_reczne(text, jsonb, date, text) to authenticated;

-- Ręczne wpisy nie kasują się po 14 dniach i nie zjadają dziennego limitu zamówień ze sklepiku.
create or replace function public.dodaj_zamowienie(p_nick text, p_pozycje jsonb, p_suma_min integer, p_suma_max integer, p_ip text, p_odcisk text)
returns table (numer bigint, blad text, powtorka boolean)
language plpgsql security invoker set search_path = '' as $$
declare v_id bigint;
begin
    perform pg_advisory_xact_lock(hashtext('dodaj_zamowienie'));
    delete from public.zamowienia z where z.status = 'nowe' and z.utworzono < now() - interval '14 days'
        and (z.pozycje->0->>'reczne') is null;
    select z.id into v_id from public.zamowienia z where z.odcisk = p_odcisk and z.utworzono > now() - interval '10 minutes' limit 1;
    if v_id is not null then return query select v_id, null::text, true; return; end if;
    if exists (select 1 from public.zamowienia z where z.ip_skrot = p_ip and z.utworzono > now() - interval '2 minutes') then
        return query select null::bigint, 'za_szybko'::text, false; return;
    end if;
    if (select count(*) from public.zamowienia z where z.ip_skrot = p_ip and z.utworzono > now() - interval '1 day') >= 5
       or (select count(*) from public.zamowienia z where z.utworzono > now() - interval '1 day' and z.odcisk not like 'reczne-%') >= 30 then
        return query select null::bigint, 'limit'::text, false; return;
    end if;
    insert into public.zamowienia (nick, pozycje, suma_min, suma_max, ip_skrot, odcisk)
    values (p_nick, p_pozycje, p_suma_min, p_suma_max, p_ip, p_odcisk) returning id into v_id;
    return query select v_id, null::text, false;
end $$;

-- Anulowane to osobny status i znika po 48 godzinach od anulowania (także wpisy ręczne).
-- Kto anulował nadal siedzi w pozycje[0].anulowal; status i godzinę pilnuje wyzwalacz,
-- więc bot, ustaw_status i dodaj_zamowienie_reczne nie muszą o nich pamiętać.
alter table public.zamowienia drop constraint zamowienia_status_check,
    add constraint zamowienia_status_check check (status in ('nowe', 'zrealizowane', 'anulowane')),
    add column anulowano timestamptz;

create function private.oznacz_anulowane()
returns trigger language plpgsql set search_path = '' as $$
begin
    if new.status = 'nowe' and new.pozycje->0 ? 'anulowal' then new.status := 'anulowane'; end if;
    if new.status <> 'anulowane' then new.anulowano := null;
    elsif tg_op = 'UPDATE' and old.status = 'anulowane' then new.anulowano := old.anulowano;
    else new.anulowano := now();
    end if;
    return new;
end $$;
create trigger zamowienia_anulowane before insert or update on public.zamowienia
    for each row execute function private.oznacz_anulowane();

-- Już anulowane: 48 godzin liczy się od teraz, bo godziny anulowania nie zapisywaliśmy.
update public.zamowienia set status = status where status = 'nowe' and pozycje->0 ? 'anulowal';

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('usun-anulowane', '*/10 * * * *',
    $$delete from public.zamowienia where status = 'anulowane' and anulowano < now() - interval '48 hours'$$);
