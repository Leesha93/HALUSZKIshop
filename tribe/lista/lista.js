// Oferty sklepiku (tabela `oferty`, ta sama, którą czyta sklepik) oraz słownik gatunków. Oferty zmienia każdy z tribu. Gatunki może dodać każdy, zmienia i usuwa je admin (pilnuje tego baza).
const COLUMNS = STAT_KEYS.flatMap(k => [k.toLowerCase(), 'mut_' + k.toLowerCase()]);
const OFFER_TYPES = ['gryzak', 'wodny', 'zbieracz', 'latacz', 'pet']; // jak w tabeli `oferty`
// Skróty DLC jak w sklepiku (translateDLC w app.js)
const DLC_NAMES = { LC: 'Lost Colony', FT: 'Fantastic Tames', ToF: 'Tides of Fortune', AST: 'Astraeos', DT: 'Dragontopia' };
const DT_SPECIES = ['GARGANTAR', 'LUMINA', 'UMBRA'];
const level = d => 1 + COLUMNS.reduce((sum, c) => sum + (Number(d[c]) || 0), 0);
const clean = s => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();

// Nazwy w sklepiku bywają zapisane różnie ("REX-S", "GRIFFIN - S", "WYVERN FIRE-S"), więc porównujemy same słowa
const nameKey = s => clean(s).replace('(DLC)', '').split(/[^A-Z0-9]+/).filter(Boolean).sort().join(' ');
const shopName = g => {
    if (!g.wariant || g.wariant === '(DLC)') return g.gatunek;
    if (g.wariant.startsWith('S-')) return `${g.gatunek} ${g.wariant.slice(2)}-S`;
    return g.gatunek + (/^(S|X|R|TEK)$/.test(g.wariant) ? '-' : ' ') + g.wariant;
};

function startApp(me, speciesRows, offerRows) {
    const { createApp, ref, reactive, computed, watch, nextTick } = Vue;
    document.getElementById('boot').remove();

    createApp({
        setup() {
            const isAdmin = me.rola === 'admin';
            const canEdit = me.rola !== 'gosc';
            const species = ref(speciesRows);
            const offers = ref(offerRows);
            const tab = ref('sklepik');
            const search = ref('');
            const busy = ref(false);
            const message = ref(null);
            const speciesForm = ref(null);
            const offerForm = ref(null);

            let timer;
            const say = (text, bad = false) => {
                message.value = { text, bad };
                clearTimeout(timer);
                timer = setTimeout(() => { message.value = null; }, bad ? 8000 : 3500);
            };
            // Jeden zapis naraz; `known` tłumaczy kody błędów bazy na ludzki język
            const run = async (work, known = {}) => {
                if (busy.value) return;
                busy.value = true;
                try { await work(); } catch (e) {
                    console.error(e);
                    say(known[e.code] || 'Nie udało się zapisać. Sprawdź internet i spróbuj ponownie.', true);
                } finally { busy.value = false; }
            };
            const reloadOffers = async () => { offers.value = await loadAll('oferty', '*'); };
            const reloadSpecies = async () => { species.value = await loadSpecies(); };

            const byId = computed(() => new Map(species.value.map(g => [g.id, g])));
            const speciesNames = computed(() => [...new Set(species.value.map(g => g.gatunek))].sort());
            const variantsOf = name => species.value.filter(g => g.gatunek === name).sort((a, b) => a.wariant.localeCompare(b.wariant));
            const order = (a, b) => a.gatunek.localeCompare(b.gatunek) || a.wariant.localeCompare(b.wariant);

            const shownSpecies = computed(() => species.value.filter(g => clean(`${g.gatunek} ${g.wariant}`).includes(clean(search.value))).sort(order));

            // --- oferty sklepiku
            // Wiersze "(DLC)" dublują standard, więc idą pierwsze i standard je nadpisuje
            const speciesByName = computed(() => new Map([...species.value].sort((a, b) => (b.wariant === '(DLC)') - (a.wariant === '(DLC)')).map(g => [nameKey(`${g.gatunek} ${g.wariant}`), g])));
            const speciesRow = o => byId.value.get(o.gatunek_id) ?? speciesByName.value.get(nameKey(o.dinek));
            // Gatunek oferty (bez wariantu), po nim grupujemy. Nazwy spoza słownika tracą tylko końcówkę wariantu.
            const speciesOf = o => speciesRow(o)?.gatunek ?? splitVariant(clean(o.dinek)).name;
            const filters = reactive({ typ: '', wariant: '', dlc: '', kastrat: '', siodlo: '', mutacje: '' });
            const grouped = ref(true);
            const sort = reactive({ key: 'dinek', desc: false });
            const opened = reactive(new Set());
            const dlcNames = computed(() => [...new Set(offers.value.map(o => o.dlc).filter(Boolean))].sort());
            const filtering = computed(() => !!(clean(search.value) || filters.typ || filters.wariant || filters.dlc || filters.kastrat || filters.siodlo || filters.mutacje));
            const clearFilters = () => { search.value = ''; filters.typ = filters.wariant = filters.dlc = filters.kastrat = filters.siodlo = filters.mutacje = ''; };
            const sortBy = key => {
                if (sort.key === key) sort.desc = !sort.desc;
                else Object.assign(sort, { key, desc: key !== 'dinek' && key !== 'typ' }); // liczby od największych
                if (key === 'min') grouped.value = false; // po różnicy układamy całą listę, a nie każdy gatunek osobno
            };
            const compare = (a, b) => {
                // kolumna „Minimalna” sortuje po różnicy między naszą ceną a minimalną
                const value = o => sort.key === 'min' ? minOf(o).diff : o[sort.key];
                const x = value(a), y = value(b);
                let r;
                if (sort.key === 'dinek') r = compareDino(x, y);
                else if (sort.key === 'typ') r = String(x).localeCompare(String(y));
                else if (x == null || y == null) return (x == null) - (y == null) || a.cena - b.cena; // braki zawsze na końcu
                else r = x - y;
                return (sort.desc ? -r : r) || a.dinek.localeCompare(b.dinek) || a.cena - b.cena || a.id - b.id;
            };
            const shownOffers = computed(() => offers.value.filter(o => clean(`${o.dinek} ${o.typ}`).includes(clean(search.value))
                && (!filters.typ || o.typ === filters.typ)
                && (!filters.wariant || (splitVariant(o.dinek).variant || '-') === filters.wariant)
                && (!filters.dlc || (filters.dlc === '-' ? !o.dlc : o.dlc === filters.dlc))
                && (!filters.mutacje || hasMutations(o, filters.mutacje))
                && (!filters.kastrat || !!o.kastrat === (filters.kastrat === 'tak'))
                && (!filters.siodlo || !!o.siodlo_max === (filters.siodlo === 'tak'))).sort(compare));
            const groups = computed(() => {
                const map = new Map();
                for (const o of shownOffers.value) {
                    const name = speciesOf(o);
                    if (!map.has(name)) map.set(name, []);
                    map.get(name).push(o);
                }
                return [...map].sort((a, b) => a[0].localeCompare(b[0])).map(([name, list]) => {
                    // w gatunku warianty trzymają się razem; wybrane sortowanie działa w ich obrębie
                    list.sort((a, b) => splitVariant(a.dinek).variant.localeCompare(splitVariant(b.dinek).variant));
                    const prices = list.map(o => o.cena);
                    const min = Math.min(...prices), max = Math.max(...prices);
                    return { name, list, prices: min === max ? `${min}` : `${min}–${max}`, ikonka: species.value.find(g => g.gatunek === name && g.ikonka)?.ikonka };
                });
            });
            // Wiersze tabeli: nagłówki grup i oferty; przy szukaniu i filtrach wszystkie grupy są rozwinięte
            const isOpen = name => filtering.value || opened.has(name);
            const offerRowsShown = computed(() => !grouped.value
                ? shownOffers.value.map(o => ({ key: o.id, o }))
                : groups.value.flatMap(group => [{ key: 'g ' + group.name, group }, ...(isOpen(group.name) ? variantRows(group) : [])]));
            // Przed każdym wariantem wiersz z jego etykietą; na liście ma ją też standard
            const tag = dinek => { const v = splitVariant(dinek); return v.label ? v : { ...v, label: 'Standard', color: '#d4a358' }; };
            const variantRows = group => group.list.flatMap((o, i) => {
                const v = tag(o.dinek);
                const first = (!i || splitVariant(group.list[i - 1].dinek).variant !== v.variant);
                return [...(first ? [{ key: `v ${group.name} ${v.variant}`, sub: { ...v, count: group.list.filter(x => splitVariant(x.dinek).variant === v.variant).length } }] : []), { key: o.id, o }];
            });
            const toggleGroup = name => { if (!opened.delete(name)) opened.add(name); };
            const allOpen = computed(() => groups.value.every(g => opened.has(g.name)));
            const toggleAll = () => { if (allOpen.value) opened.clear(); else groups.value.forEach(g => opened.add(g.name)); };
            // Nazwa oferty wynika z wybranego wariantu: taka jak w istniejących ofertach, a dla nowego ze słownika
            let original = {};
            const nameFor = id => {
                if (id === original.id && original.dinek) return original.dinek;
                const g = byId.value.get(id);
                return g ? offers.value.find(o => o.gatunek_id === id)?.dinek ?? shopName(g) : '';
            };
            const formVariants = computed(() => variantsOf(offerForm.value?.gatunek).filter((g, i, all) => g.wariant !== '(DLC)' || all.length === 1));
            const pickVariant = id => { Object.assign(offerForm.value, { gatunek_id: id, dinek: nameFor(id) }); };
            const pickSpecies = () => pickVariant(formVariants.value[0]?.id ?? null);
            const openOffer = o => {
                const g = o && speciesRow(o);
                original = { id: g?.id, dinek: o?.dinek };
                offerForm.value = {
                    gatunek: g?.gatunek ?? '', gatunek_id: g?.id ?? null,
                    id: o?.id, mode: o?.cena ? null : 'min', // 'min' | 'sug': cena idzie za kalkulatorem, null: wpisana ręcznie
                    dinek: o?.dinek ?? '', cena: o?.cena ?? null, typ: o?.typ ?? '', dlc: o?.dlc ?? '',
                    kastrat: !!o?.kastrat, siodlo_max: !!o?.siodlo_max, nowosc: !!o?.nowosc,
                    ...Object.fromEntries(COLUMNS.map(c => [c, o?.[c] ?? null]))
                };
            };
            const overMutated = o => COLUMNS.some(c => c.startsWith('mut_') && o[c] >= 100);
            const mustNeuter = computed(() => !!offerForm.value && overMutated(offerForm.value));

            // Siodło max z bazy: jeśli oferta bez mutacji ma je, mają je też wszystkie mutacje tego dino (i wariantu)
            const isMutated = o => COLUMNS.some(c => c.startsWith('mut_') && o[c] > 0);
            // Filtr mutacji: „tak”, „nie” albo progi, np. „160,162” (któraś statystyka ma dokładnie tyle)
            const hasMutations = (o, wanted) => wanted === 'tak' || wanted === 'nie'
                ? isMutated(o) === (wanted === 'tak')
                : wanted.split(',').some(n => STAT_KEYS.some(k => o['mut_' + k.toLowerCase()] === Number(n)));
            const sameName = dinek => offers.value.filter(o => nameKey(o.dinek) === nameKey(dinek));
            const baseSaddle = computed(() => !!offerForm.value && isMutated(offerForm.value)
                && sameName(offerForm.value.dinek).some(o => o.id !== offerForm.value.id && !isMutated(o) && o.siodlo_max));

            // Cena minimalna z kalkulatora serwera dla tego, co jest w formularzu
            const price = ref({ status: 'off' }); // off | unknown | loading | ok | error
            const queryFor = o => {
                if (!clean(o.dinek) || level(o) < 2) return '';
                const shop = speciesRow(o)?.cena_bazowa;
                return shop ? JSON.stringify({ shop, lvl: level(o), neutered: !!o.kastrat || overMutated(o), traits: STAT_KEYS.map(k => Number(o['mut_' + k.toLowerCase()]) || 0) }) : 'unknown';
            };
            const priceQuery = computed(() => (offerForm.value ? queryFor(offerForm.value) : ''));
            const askPrice = async query => {
                if (!query || query === 'unknown') return { status: query || 'off', query };
                const { data, error } = await db.functions.invoke('cena', { body: JSON.parse(query) });
                if (error) return { status: 'error', query };
                remember(query, data.min);
                return { status: 'ok', query, ...data };
            };

            // Kolumna „Minimalna”: pytamy tylko o widoczne oferty, po kilka naraz. Wynik pamiętamy w przeglądarce przez dobę.
            const MIN_KEY = 'haluszki_ceny_min', DAY = 24 * 60 * 60 * 1000;
            let cached = {};
            try {
                cached = Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(MIN_KEY)) || {}).filter(([, v]) => Date.now() - v.at < DAY));
            } catch { /* zepsuta pamięć podręczna: pytamy od nowa */ }
            const minimums = reactive(cached); // zapytanie -> { min, at } albo { failed: true }
            const remember = (query, min) => {
                minimums[query] = { min, at: Date.now() };
                localStorage.setItem(MIN_KEY, JSON.stringify(Object.fromEntries(Object.entries(minimums).filter(([, v]) => v.min))));
            };
            const queue = new Set();
            let workers = 0;
            const work = async () => {
                workers++;
                for (const query of queue) {
                    queue.delete(query);
                    const result = await askPrice(query).catch(() => ({ status: 'error' }));
                    if (result.status !== 'ok') minimums[query] = { failed: true };
                }
                workers--;
            };
            const minOf = o => {
                const query = queryFor(o);
                if (!query || query === 'unknown') return { text: '–', title: 'Nie ma czym policzyć: brak gatunku w słowniku albo statystyk.' };
                const known = minimums[query];
                if (!known) return { text: '…' };
                if (known.failed) return { text: '?', title: 'Kalkulator serwera nie odpowiedział. Odśwież stronę, żeby spróbować ponownie.' };
                return { text: known.min, diff: o.cena - known.min };
            };
            let priceTimer;
            watch(priceQuery, query => {
                clearTimeout(priceTimer);
                price.value = { status: query ? 'loading' : 'off' };
                priceTimer = setTimeout(async () => {
                    const result = await askPrice(query);
                    if (query !== priceQuery.value) return;
                    price.value = result;
                    if (result.status === 'ok' && offerForm.value?.mode) offerForm.value.cena = roundUp(result[offerForm.value.mode]);
                }, 400);
            });
            const tooCheap = computed(() => price.value.status === 'ok' && offerForm.value?.cena < price.value.min);
            const priceText = computed(() => ({
                off: 'Wybierz dino i wpisz statystyki, a sprawdzę ceny w kalkulatorze serwera.',
                unknown: 'Nie ma tego dino w zakładce Gatunki, więc nie sprawdzę ceny minimalnej.',
                loading: 'Pytam kalkulator serwera o cenę…',
                error: 'Kalkulator serwera nie odpowiada. Ceny minimalnej nie sprawdzono.',
                ok: tooCheap.value ? `Za tanio. Cena minimalna to ${price.value.min} DD.` : 'Ceny z kalkulatora serwera.'
            })[price.value.status]);

            // Wybór i korekta ceny w karcie oferty, tak samo jak przy wycenie w łączniku (to samo zaokrąglanie)
            const ROUND_KEY = 'haluszki_zaokraglanie';
            const savedRound = localStorage.getItem(ROUND_KEY);
            const priceRound = ref(['0', '100', '500'].includes(savedRound) ? Number(savedRound) : 100);
            const roundUp = value => priceRound.value ? Math.ceil(value / priceRound.value) * priceRound.value : value;
            // Przy sortowaniu po różnicy potrzebne są wszystkie pokazywane oferty, nie tylko rozwinięte.
            // Klucz bez kolejności, żeby przestawianie wierszy po każdej odpowiedzi nie ponawiało pytań.
            const needed = computed(() => (sort.key === 'min' ? shownOffers.value : offerRowsShown.value.flatMap(r => r.o || [])).map(queryFor));
            const pending = computed(() => sort.key === 'min' ? needed.value.filter(q => q && q !== 'unknown' && !minimums[q]).length : 0);
            watch(() => [...new Set(needed.value)].sort().join('\n'), key => {
                const queries = key.split('\n');
                queue.clear(); // zostają tylko te, które są teraz na ekranie
                for (const q of queries) if (q && q !== 'unknown' && !minimums[q]?.min) { delete minimums[q]; queue.add(q); }
                while (workers < 3 && workers < queue.size) work();
            }, { immediate: true });
            const pickPrice = mode => { Object.assign(offerForm.value, { mode, cena: roundUp(price.value[mode]) }); };
            const setPriceRound = step => {
                priceRound.value = step;
                localStorage.setItem(ROUND_KEY, String(step));
                const f = offerForm.value;
                if (price.value.status !== 'ok') return;
                if (f.mode) f.cena = roundUp(price.value[f.mode]);
                else if (f.cena) f.cena = roundUp(Math.max(f.cena, price.value.min));
            };
            const adjustPrice = amount => {
                if (price.value.status !== 'ok') return;
                let target = (offerForm.value.cena || price.value.min) + amount;
                // przy obniżaniu schodzimy na niższy próg
                if (amount < 0 && priceRound.value) target = Math.floor(target / priceRound.value) * priceRound.value;
                // Regulamin: nie wolno schodzić poniżej ceny minimalnej
                Object.assign(offerForm.value, { mode: null, cena: Math.max(price.value.min, target) });
            };

            // Oferta z dino przysłanego z łącznika. Jeśli taka sama już jest, otwiera ją do edycji.
            const offerFromDino = (d, cena = null) => {
                const key = nameKey(`${d.g.gatunek} ${d.g.wariant}`);
                const values = Object.fromEntries(COLUMNS.map(c => [c, d[c] || null]));
                const sameDino = offers.value.filter(o => nameKey(o.dinek) === key);
                const same = sameDino.find(o => COLUMNS.every(c => (o[c] || null) === values[c]));
                tab.value = 'sklepik';
                search.value = '';
                if (same) { openOffer(same); return say('Takie dino już jest w sklepiku. Otwieram tę ofertę.'); }
                const related = sameDino[0] || offers.value.find(o => speciesRow(o)?.gatunek === d.g.gatunek);
                openOffer({ ...values, gatunek_id: sameDino[0]?.gatunek_id, dinek: sameDino[0]?.dinek || shopName(d.g), typ: related?.typ, dlc: related ? related.dlc : DT_SPECIES.includes(d.g.gatunek) ? 'DT' : '', kastrat: d.kastrat, siodlo_max: d.siodlo_max, cena });
            };
            const offerErrors = { 23514: 'Nazwa nie może zawierać znaków < > " / \\ & ` $, a cena musi być większa od zera.' };
            const saveOffer = () => run(async () => {
                const f = offerForm.value;
                const record = {
                    dinek: clean(f.dinek), gatunek_id: f.gatunek_id, cena: f.cena, typ: f.typ, dlc: f.dlc || null,
                    kastrat: f.kastrat || mustNeuter.value, siodlo_max: f.siodlo_max || baseSaddle.value, nowosc: f.nowosc,
                    // puste pole to brak statystyki, a nie zero; mutacja 0 to brak mutacji
                    ...Object.fromEntries(COLUMNS.map(c => [c, Number.isFinite(f[c]) && (f[c] || !c.startsWith('mut_')) ? f[c] : null]))
                };
                if (!record.dinek || !record.gatunek_id) return say('Wybierz gatunek i wariant.', true);
                // Regulamin: nie wolno sprzedawać poniżej ceny minimalnej
                const checked = price.value.status === 'ok' && price.value.query === priceQuery.value ? price.value : await askPrice(priceQuery.value);
                price.value = checked;
                if (checked.status === 'ok' && record.cena < checked.min) return say(`Za tanio. Cena minimalna to ${checked.min} DD.`, true);
                if (checked.status !== 'ok' && !confirm('Nie udało się sprawdzić ceny minimalnej. Zapisać ofertę mimo to?')) return;
                const saved = await must(f.id ? db.from('oferty').update(record).eq('id', f.id).select('id') : db.from('oferty').insert(record).select('id'));
                // Zapisana baza z siodłem max przenosi je na istniejące oferty z mutacjami
                const inherit = saved.length && record.siodlo_max && !isMutated(record)
                    ? sameName(record.dinek).filter(o => isMutated(o) && !o.siodlo_max).map(o => o.id) : [];
                if (inherit.length) await must(db.from('oferty').update({ siodlo_max: true }).in('id', inherit));
                await reloadOffers();
                if (!saved.length) return say('Tej oferty nie udało się zmienić. Mogła zostać w międzyczasie usunięta.', true);
                offerForm.value = null;
                opened.add(speciesOf(record));
                say(inherit.length ? `Zapisano w sklepiku. Siodło max dodane też do ofert z mutacjami: ${inherit.length}.` : 'Zapisano w sklepiku.');
            }, offerErrors);
            // Kopia oferty jako punkt wyjścia do nowej
            const copyOffer = o => { openOffer({ ...o, id: undefined }); say('To kopia. Popraw, co trzeba, i zapisz jako nową ofertę.'); };

            // Szybka zmiana ceny wprost w tabeli, z tą samą kontrolą ceny minimalnej co w formularzu
            const edit = ref(null); // { id, cena }
            const editPrice = o => {
                edit.value = { id: o.id, cena: o.cena };
                nextTick(() => document.getElementById('price-input')?.select());
            };
            const savePrice = o => run(async () => {
                const cena = edit.value?.cena;
                if (cena === o.cena) { edit.value = null; return; }
                if (!Number.isInteger(cena) || cena < 1 || cena > 10000000) return say('Wpisz cenę jako liczbę większą od zera.', true);
                const checked = await askPrice(queryFor(o));
                if (checked.status === 'ok' && cena < checked.min) return say(`Za tanio. Cena minimalna to ${checked.min} DD.`, true);
                if (checked.status !== 'ok' && !confirm('Nie udało się sprawdzić ceny minimalnej. Zapisać cenę mimo to?')) return;
                // Regulamin: od 100 pkt mutacji tylko kastrat
                const record = overMutated(o) ? { cena, kastrat: true } : { cena };
                const saved = await must(db.from('oferty').update(record).eq('id', o.id).select('id'));
                await reloadOffers();
                edit.value = null;
                say(saved.length ? `Zapisano cenę ${o.dinek}: ${cena} DD.` : 'Tej oferty nie udało się zmienić. Mogła zostać w międzyczasie usunięta.', !saved.length);
            }, offerErrors);

            const removeOffer = o => {
                if (!confirm(`Usunąć ze sklepiku ofertę ${o.dinek} za ${o.cena} DD?`)) return;
                run(async () => { await must(db.from('oferty').delete().eq('id', o.id)); await reloadOffers(); say('Usunięto ze sklepiku.'); });
            };

            // Połączenie przysłane z łącznika przyciskiem „Do sklepiku”
            const sent = sessionStorage.getItem('haluszki_do_sklepiku');
            if (sent && canEdit) {
                sessionStorage.removeItem('haluszki_do_sklepiku');
                const { cena, ...d } = JSON.parse(sent);
                offerFromDino(d, cena);
            }

            // --- gatunki
            const icons = computed(() => [...new Map(species.value.filter(g => g.ikonka).sort(order).map(g => [g.ikonka, g.gatunek]))].sort((a, b) => a[1].localeCompare(b[1])));
            // Nowy wariant bierze ikonkę swojego gatunku
            const knownIcon = computed(() => speciesForm.value && species.value.find(g => g.gatunek === clean(speciesForm.value.gatunek) && g.ikonka)?.ikonka);
            const openSpecies = g => {
                speciesForm.value = { id: g?.id, gatunek: g?.gatunek ?? '', wariant: g?.wariant ?? '', cena_bazowa: g?.cena_bazowa ?? null, ikonka: g?.ikonka ?? null };
            };
            const saveSpecies = () => run(async () => {
                const f = speciesForm.value;
                const record = { gatunek: clean(f.gatunek), wariant: clean(f.wariant), cena_bazowa: f.cena_bazowa, ikonka: knownIcon.value || f.ikonka };
                if (!record.gatunek) return say('Wpisz nazwę gatunku.', true);
                await must(f.id ? db.from('gatunki').update(record).eq('id', f.id) : db.from('gatunki').insert(record));
                await reloadSpecies();
                speciesForm.value = null;
                say('Zapisano.');
            }, { 23505: 'Ten gatunek z tym wariantem już jest na liście.' });
            const removeSpecies = g => {
                if (!confirm(`Usunąć ${g.gatunek} ${g.wariant || 'Standard'} ze słownika?`)) return;
                run(async () => { await must(db.from('gatunki').delete().eq('id', g.id)); await reloadSpecies(); say('Usunięto.'); },
                    { 23503: 'W łączniku są dino tego gatunku. Najpierw je usuń albo zmień im gatunek.' });
            };

            return {
                STAT_KEYS, level, isAdmin, canEdit, tab, search, busy, message, shownSpecies, speciesNames, variantsOf,
                OFFER_TYPES, DLC_NAMES, VARIANTS, splitVariant, tag, formVariants, pickVariant, pickSpecies, offers, shownOffers, filters, grouped, sort, sortBy, dlcNames, filtering, clearFilters, offerRowsShown, isOpen, toggleGroup, allOpen, toggleAll, edit, editPrice, savePrice, copyOffer, offerForm, openOffer, offerFromDino, minOf, pending, mustNeuter, tooCheap, priceText, price, priceRound, pickPrice, setPriceRound, adjustPrice, saveOffer, removeOffer, baseSaddle, isMutated,
                speciesForm, openSpecies, saveSpecies, removeSpecies, icons, knownIcon
            };
        }
    }).mount('#app');
}

// Przypięty nagłówek tabeli ofert (style w index.html). Na telefonie baner się nie przykleja, więc nagłówek idzie na samą górę.
function pinHead() {
    const box = document.getElementById('oferty-tabela');
    if (!box) return;
    const banner = document.querySelector('.banner');
    const top = getComputedStyle(banner).position === 'sticky' ? banner.offsetHeight : 0;
    const table = box.querySelector('table');
    box.style.setProperty('--banner-h', `${top}px`);
    box.classList.toggle('fits', table.offsetWidth <= box.clientWidth);
    const max = table.offsetHeight - table.tHead.offsetHeight;
    box.style.setProperty('--head-y', `${Math.max(0, Math.min(top - box.getBoundingClientRect().top, max))}px`);
}
addEventListener('scroll', pinHead, { passive: true });
new ResizeObserver(pinHead).observe(document.body);

requireMember()
    .then(async me => startApp(me, ...await Promise.all([loadSpecies(), loadAll('oferty', '*')])))
    .catch(showBootError);
