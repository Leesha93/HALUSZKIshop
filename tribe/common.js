// Wspólne dla podstron Strefy tribu: połączenie z bazą, sprawdzenie dostępu, słownik gatunków.
// Danych pilnuje baza (RLS); przekierowanie niżej jest tylko dla wygody.
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce' } });

const discordIdOf = session => (session.user.identities || []).find(i => i.provider === 'discord')?.id || '';

// Zwraca wpis zalogowanego członka albo odsyła do strony logowania
async function requireMember() {
    const { data: { session } } = await db.auth.getSession();
    if (session) {
        const { data, error } = await db.from('czlonkowie').select('nick,rola').eq('discord_id', discordIdOf(session)).maybeSingle();
        if (error) throw error;
        if (data) return data;
        // Gość ogląda strony, ale nie widzi edycji; zapisu i tak nie przyjmie baza
        const { data: guest } = await db.from('goscie').select('nick').eq('discord_id', discordIdOf(session)).maybeSingle();
        if (guest) {
            document.documentElement.classList.add('guest');
            return { ...guest, rola: 'gosc' };
        }
    }
    location.replace('../');
    return new Promise(() => {});
}

// Supabase oddaje najwyżej 1000 wierszy naraz
async function loadAll(table, columns) {
    const rows = [];
    for (;;) {
        const { data, error } = await db.from(table).select(columns).order('id').range(rows.length, rows.length + 999);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 1000) return rows;
    }
}

const loadSpecies = () => loadAll('gatunki', 'id,gatunek,wariant,cena_bazowa,ikonka');

const STAT_KEYS = ['HP', 'STAM', 'WH', 'DMG', 'OX', 'FOOD'];
const statColumns = (stats, mut) => Object.fromEntries(STAT_KEYS.flatMap(k => [
    [k.toLowerCase(), Number(stats?.[k]) || 0],
    ['mut_' + k.toLowerCase(), Number(mut?.[k]) || 0]
]));

const must = async query => {
    const { data, error } = await query;
    if (error) throw error;
    return data;
};

// Zdejmuje dino z łącznika ('w_laczniku') albo z listy ('na_liscie'). Kasuje je dopiero, gdy nie ma go też w tym drugim miejscu.
async function takeOff(ids, place) {
    const other = place === 'w_laczniku' ? 'na_liscie' : 'w_laczniku';
    for (let i = 0; i < ids.length; i += 200) {
        const part = ids.slice(i, i + 200);
        await must(db.from('dino').delete().in('id', part).eq(other, false));
        await must(db.from('dino').update({ [place]: false }).in('id', part));
    }
}

function showBootError(err) {
    console.error(err);
    document.getElementById('boot').textContent = 'Nie udało się wczytać danych. Odśwież stronę za chwilę.';
}
