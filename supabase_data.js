// Pobieranie ofert z Supabase. Używane przez sklepik (przeglądarka) i przy publikacji strony (Node).
// Klucz "publishable" (anon) jest publiczny z założenia: pozwala tylko czytać tabelę ofert.
const SUPABASE_URL = 'https://pkngrfgvdgqypxeooxos.supabase.co';
const SUPABASE_KEY = 'sb_publishable_bfH49wv7mo2BO2XyZnEiyQ_eBRY8Uw5';

// Warianty z własną etykietą; standard i żywioły (np. WYVERN FIRE) jej nie mają
const VARIANTS = {
    S: { label: 'S', color: '#3b82f6' }, X: { label: 'X', color: '#ef4444' }, R: { label: 'R', color: '#4ade80' },
    TEK: { label: 'Tek', color: '#00ffee' }, ABERRANT: { label: 'Aberrant', color: '#a855f7' }
};
// "GIGANOTOSAURUS - TEK" -> { name: 'GIGANOTOSAURUS', variant: 'TEK', label: 'Tek', color }
function splitVariant(dinek) {
    const full = String(dinek || '').trim();
    const m = full.match(/^(.+?)(?:\s*-\s*|\s+)(S|X|R|TEK|ABERRANT)$/i);
    const variant = m ? m[2].toUpperCase() : '';
    return { name: m ? m[1] : full, variant, ...(VARIANTS[variant] || { label: '', color: '' }) };
}
// Kolejność: gatunek, potem standard i kolejne warianty
const compareDino = (a, b) => {
    const x = splitVariant(a), y = splitVariant(b);
    return x.name.localeCompare(y.name) || x.variant.localeCompare(y.variant);
};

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
    offer.SPECIES_PRICE = text(row.gatunki?.cena_bazowa);
    offer.NOWOSC = flag(row.nowosc, 'X');
    offer['SIODLO MAX'] = flag(row.siodlo_max, 'X');
    return offer;
}

// Zwraca listę ofert albo null, gdy Supabase jest niedostępne (wtedy zostaje zapisana kopia)
async function fetchOffers(timeoutMs = 4000) {
    if (!SUPABASE_KEY) return null;
    try {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/oferty?select=*,gatunki(cena_bazowa)&order=id`, {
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

if (typeof module !== 'undefined') module.exports = { mapOffer, fetchOffers, splitVariant };
