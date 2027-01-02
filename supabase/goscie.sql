-- Goście Strefy tribu: tylko podgląd. Celowo osobna tabela, nie rola w `czlonkowie`:
-- wszystkie prawa zapisu, funkcje bazy i bot pytają o `czlonkowie`, więc gość nie dostaje ich z automatu.
-- Gość dostaje wyłącznie polityki SELECT poniżej. Dodaje się go po ID z Discorda:
--   insert into public.goscie (discord_id, nick) values ('123456789012345678', 'Nick');
create table public.goscie (
    discord_id text primary key check (discord_id ~ '^[0-9]{15,22}$'),
    nick text not null,
    dodano timestamptz not null default now()
);

create function private.czy_gosc()
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from auth.identities i join public.goscie g on g.discord_id = i.provider_id
        where i.user_id = auth.uid() and i.provider = 'discord')
$$;
revoke all on function private.czy_gosc() from public, anon;
grant execute on function private.czy_gosc() to authenticated;

alter table public.goscie enable row level security;
revoke all on public.goscie from anon, authenticated;
grant select, insert, update, delete on public.goscie to authenticated;
create policy "goscie: odczyt" on public.goscie for select to authenticated
    using ((select private.moja_rola()) is not null or (select private.czy_gosc()));
create policy "goscie: dodaje admin" on public.goscie for insert to authenticated
    with check ((select private.moja_rola()) = 'admin');
create policy "goscie: zmienia admin" on public.goscie for update to authenticated
    using ((select private.moja_rola()) = 'admin') with check ((select private.moja_rola()) = 'admin');
create policy "goscie: usuwa admin" on public.goscie for delete to authenticated
    using ((select private.moja_rola()) = 'admin');

create policy "czlonkowie: odczyt dla gościa" on public.czlonkowie for select to authenticated using ((select private.czy_gosc()));
create policy "gatunki: odczyt dla gościa" on public.gatunki for select to authenticated using ((select private.czy_gosc()));
create policy "dino: odczyt dla gościa" on public.dino for select to authenticated using ((select private.czy_gosc()));
create policy "zamowienia: odczyt dla gościa" on public.zamowienia for select to authenticated using ((select private.czy_gosc()));
