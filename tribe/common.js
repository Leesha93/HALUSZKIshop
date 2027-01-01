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

function showBootError(err) {
    console.error(err);
    document.getElementById('boot').textContent = 'Nie udało się wczytać danych. Odśwież stronę za chwilę.';
}
