// Pobieranie ofert z Supabase. Używane przez sklepik (przeglądarka) i przy publikacji strony (Node).
// Klucz "publishable" (anon) jest publiczny z założenia: pozwala tylko czytać tabelę ofert.
const SUPABASE_URL = 'https://pkngrfgvdgqypxeooxos.supabase.co';
const SUPABASE_KEY = 'sb_publishable_bfH49wv7mo2BO2XyZnEiyQ_eBRY8Uw5';

// Wiersz z tabeli `oferty` -> format, którego oczekuje sklepik
function mapOffer(row) {
    const text = v => (v === null || v === undefined ? '' : String(v));
    const flag = (v, mark) => (v ? mark : '');
    const offer = { DINEK: text(row.dinek).trim().toUpperCase(), CENA: text(row.cena), typ: text(row.typ), LVL: text(row.lvl) };
    ['HP', 'STAM', 'WH', 'DMG', 'OX', 'FOOD'].forEach(stat => {
        offer[stat] = text(row[stat.toLowerCase()]);
        offer['mut ' + stat] = text(row['mut_' + stat.toLowerCase()]);
    });
    offer.KASTRAT = flag(row.kastrat, 'KASTRAT');
    offer.DLC = text(row.dlc);
    offer.NOWOSC = flag(row.nowosc, 'X');
    offer['SIODLO MAX'] = flag(row.siodlo_max, 'X');
    return offer;
}

// Zwraca listę ofert albo null, gdy Supabase jest niedostępne (wtedy zostaje zapisana kopia)
async function fetchOffers(timeoutMs = 4000) {
    if (!SUPABASE_KEY) return null;
    try {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/oferty?select=*&order=id`, {
            headers: { apikey: SUPABASE_KEY },
            signal: AbortSignal.timeout(timeoutMs)
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rows = await res.json();
        return rows.length ? rows.map(mapOffer) : null;
    } catch (err) {
        console.warn('Nie udało się pobrać ofert z Supabase:', err.message);
        return null;
    }
}

if (typeof module !== 'undefined') module.exports = { mapOffer, fetchOffers };
