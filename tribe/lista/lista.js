// Wspólna lista dino tribu, oferty sklepiku (tabela `oferty`, ta sama, którą czyta sklepik) oraz słownik gatunków. Oferty zmienia każdy z tribu. Gatunki może dodać każdy, zmienia i usuwa je admin (pilnuje tego baza).
const COLUMNS = STAT_KEYS.flatMap(k => [k.toLowerCase(), 'mut_' + k.toLowerCase()]);
const OFFER_TYPES = ['gryzak', 'wodny', 'zbieracz', 'latacz', 'pet']; // jak w tabeli `oferty`
const level = d => 1 + COLUMNS.reduce((sum, c) => sum + (Number(d[c]) || 0), 0);
const clean = s => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();

// Nazwy w sklepiku bywają zapisane różnie ("REX-S", "GRIFFIN - S", "WYVERN FIRE-S"), więc porównujemy same słowa
const nameKey = s => clean(s).replace('(DLC)', '').split(/[^A-Z0-9]+/).filter(Boolean).sort().join(' ');
const shopName = g => {
    if (!g.wariant || g.wariant === '(DLC)') return g.gatunek;
    if (g.wariant.startsWith('S-')) return `${g.gatunek} ${g.wariant.slice(2)}-S`;
    return g.gatunek + (/^(S|X|R|TEK)$/.test(g.wariant) ? '-' : ' ') + g.wariant;
};

function startApp(me, speciesRows, dinoRows, offerRows) {
    const { createApp, ref, computed, watch } = Vue;
    document.getElementById('boot').remove();

    createApp({
        setup() {
            const isAdmin = me.rola === 'admin';
            const species = ref(speciesRows);
            const allDinos = ref(dinoRows); // razem z tymi, które są tylko w łączniku
            const dinos = computed(() => allDinos.value.filter(d => d.na_liscie));
            const offers = ref(offerRows);
            const tab = ref('dino');
            const search = ref('');
            const busy = ref(false);
            const message = ref(null);
            const dinoForm = ref(null);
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
            const reloadDinos = async () => { allDinos.value = await loadAll('dino', '*'); };
            const reloadOffers = async () => { offers.value = await loadAll('oferty', '*'); };
            const reloadSpecies = async () => { species.value = await loadSpecies(); };

            const byId = computed(() => new Map(species.value.map(g => [g.id, g])));
            const speciesNames = computed(() => [...new Set(species.value.map(g => g.gatunek))].sort());
            const variantsOf = name => species.value.filter(g => g.gatunek === name).sort((a, b) => a.wariant.localeCompare(b.wariant));
            const order = (a, b) => a.gatunek.localeCompare(b.gatunek) || a.wariant.localeCompare(b.wariant);

            const shownDinos = computed(() => {
                const q = clean(search.value);
                return dinos.value
                    .map(d => ({ ...d, g: byId.value.get(d.gatunek_id) || { gatunek: '?', wariant: '' } }))
                    .filter(d => clean(`${d.g.gatunek} ${d.g.wariant} ${d.nazwa}`).includes(q))
                    .sort((a, b) => order(a.g, b.g) || a.id - b.id);
            });
            const shownSpecies = computed(() => species.value.filter(g => clean(`${g.gatunek} ${g.wariant}`).includes(clean(search.value))).sort(order));

            // --- dino
            const openDino = d => {
                const g = d ? d.g : byId.value.get(variantsOf(speciesNames.value[0])[0]?.id);
                dinoForm.value = {
                    id: d?.id, gatunek: g?.gatunek, gatunek_id: g?.id, nazwa: d?.nazwa ?? '', plec: d?.plec ?? '',
                    kastrat: !!d?.kastrat, siodlo_max: !!d?.siodlo_max,
                    ...Object.fromEntries(COLUMNS.map(c => [c, d?.[c] ?? 0]))
                };
            };
            const pickFirstVariant = () => { dinoForm.value.gatunek_id = variantsOf(dinoForm.value.gatunek)[0]?.id; };
            const saveDino = () => run(async () => {
                const f = dinoForm.value;
                const record = {
                    gatunek_id: f.gatunek_id, nazwa: f.nazwa || 'Dino', plec: f.plec, kastrat: f.kastrat, siodlo_max: f.siodlo_max,
                    zmieniono: new Date().toISOString(), ...Object.fromEntries(COLUMNS.map(c => [c, Number(f[c]) || 0]))
                };
                const saved = await must(f.id ? db.from('dino').update(record).eq('id', f.id).select('id') : db.from('dino').insert(record).select('id'));
                await reloadDinos();
                if (!saved.length) return say('Ktoś w międzyczasie usunął to dino. Możesz dodać je od nowa.', true);
                dinoForm.value = null;
                say('Zapisano.');
            });
            const removeDino = d => {
                if (!confirm(`Usunąć ${d.g.gatunek} ${d.g.wariant} „${d.nazwa}” z listy tribu?`)) return;
                run(async () => { await takeOff([d.id], 'na_liscie'); await reloadDinos(); say('Usunięto.'); });
            };

            // Plik JSON z eksportu łącznika: dodaje dino, których jeszcze nie ma na liście
            const importFile = e => {
                const file = e.target.files[0];
                e.target.value = '';
                if (!file) return;
                run(async () => {
                    let groups;
                    try { groups = JSON.parse(await file.text()); } catch { groups = null; }
                    if (!Array.isArray(groups)) return say('To nie jest plik z eksportu łącznika.', true);
                    await reloadDinos();
                    const key = d => JSON.stringify([d.gatunek_id, d.nazwa, d.plec, ...COLUMNS.map(c => d[c])]);
                    const have = new Map(allDinos.value.map(d => [key(d), d]));
                    const fresh = [], show = [], unknown = new Set();
                    let skipped = 0;
                    for (const group of groups) {
                        const specimens = Array.isArray(group?.specimens) ? group.specimens : [];
                        const g = species.value.find(x => x.gatunek === clean(group?.species) && x.wariant === clean(group?.variant));
                        if (!g) { if (specimens.length) unknown.add(`${group?.species} ${group?.variant || ''}`.trim()); continue; }
                        for (const s of specimens) {
                            const sex = clean(s.sex)[0];
                            const d = { gatunek_id: g.id, nazwa: s.name || 'Dino', plec: sex === 'M' || sex === 'F' ? sex : '', ...statColumns(s.stats, s.mut) };
                            const same = have.get(key(d));
                            if (same) { if (same.na_liscie || show.includes(same.id)) skipped++; else show.push(same.id); continue; }
                            have.set(key(d), { na_liscie: true });
                            fresh.push(d);
                        }
                    }
                    if (show.length) await must(db.from('dino').update({ na_liscie: true }).in('id', show));
                    if (fresh.length) await must(db.from('dino').insert(fresh));
                    await reloadDinos();
                    say(`Dodano: ${fresh.length + show.length}.` + (skipped ? ` Już były na liście: ${skipped}.` : '')
                        + (unknown.size ? ` Pominięto, bo nie ma ich w zakładce Gatunki: ${[...unknown].join(', ')}.` : ''), unknown.size > 0);
                });
            };

            // --- oferty sklepiku
            const shownOffers = computed(() => offers.value.filter(o => clean(`${o.dinek} ${o.typ}`).includes(clean(search.value)))
                .sort((a, b) => a.dinek.localeCompare(b.dinek) || a.cena - b.cena));
            const offerNames = computed(() => [...new Set(offers.value.map(o => o.dinek))].sort());
            const openOffer = o => {
                offerForm.value = {
                    id: o?.id, autoCena: !o?.cena, dinek: o?.dinek ?? '', cena: o?.cena ?? null, typ: o?.typ ?? '', dlc: o?.dlc ?? '',
                    kastrat: !!o?.kastrat, siodlo_max: !!o?.siodlo_max, nowosc: !!o?.nowosc,
                    ...Object.fromEntries(COLUMNS.map(c => [c, o?.[c] ?? null]))
                };
            };
            const speciesByName = computed(() => new Map(species.value.map(g => [nameKey(`${g.gatunek} ${g.wariant}`), g])));
            const mustNeuter = computed(() => !!offerForm.value && COLUMNS.some(c => c.startsWith('mut_') && offerForm.value[c] >= 100));

            // Cena minimalna z kalkulatora serwera dla tego, co jest w formularzu
            const price = ref({ status: 'off' }); // off | unknown | loading | ok | error
            const priceQuery = computed(() => {
                const f = offerForm.value;
                if (!f || !clean(f.dinek) || level(f) < 2) return '';
                const shop = speciesByName.value.get(nameKey(f.dinek))?.cena_bazowa;
                return shop ? JSON.stringify({ shop, lvl: level(f), neutered: f.kastrat || mustNeuter.value, traits: STAT_KEYS.map(k => Number(f['mut_' + k.toLowerCase()]) || 0) }) : 'unknown';
            });
            const askPrice = async query => {
                if (!query || query === 'unknown') return { status: query || 'off', query };
                const { data, error } = await db.functions.invoke('cena', { body: JSON.parse(query) });
                return error ? { status: 'error', query } : { status: 'ok', query, ...data };
            };
            let priceTimer;
            watch(priceQuery, query => {
                clearTimeout(priceTimer);
                price.value = { status: query ? 'loading' : 'off' };
                priceTimer = setTimeout(async () => {
                    const result = await askPrice(query);
                    if (query !== priceQuery.value) return;
                    price.value = result;
                    if (result.status === 'ok' && offerForm.value?.autoCena) offerForm.value.cena = Math.ceil(result.min / 100) * 100;
                }, 400);
            });
            const tooCheap = computed(() => price.value.status === 'ok' && offerForm.value?.cena < price.value.min);
            const priceText = computed(() => ({
                off: 'Cena minimalna pojawi się po wpisaniu dino i statystyk.',
                unknown: 'Nie ma tego dino w zakładce Gatunki, więc nie sprawdzę ceny minimalnej.',
                loading: 'Pytam kalkulator serwera o cenę minimalną…',
                error: 'Kalkulator serwera nie odpowiada. Ceny minimalnej nie sprawdzono.',
                ok: `${tooCheap.value ? 'Za tanio. ' : ''}Cena minimalna: ${price.value.min} DD, sugerowana: ${price.value.sug} DD.`
            })[price.value.status]);

            // Oferta z dino (z listy albo z łącznika). Jeśli taka sama już jest, otwiera ją do edycji.
            const offerFromDino = (d, cena = null) => {
                const key = nameKey(`${d.g.gatunek} ${d.g.wariant}`);
                const values = Object.fromEntries(COLUMNS.map(c => [c, d[c] || null]));
                const sameDino = offers.value.filter(o => nameKey(o.dinek) === key);
                const same = sameDino.find(o => COLUMNS.every(c => (o[c] || null) === values[c]));
                tab.value = 'sklepik';
                search.value = '';
                if (same) { openOffer(same); return say('Takie dino już jest w sklepiku. Otwieram tę ofertę.'); }
                const related = sameDino[0] || offers.value.find(o => speciesByName.value.get(nameKey(o.dinek))?.gatunek === d.g.gatunek);
                openOffer({ ...values, dinek: sameDino[0]?.dinek || shopName(d.g), typ: related?.typ, dlc: related?.dlc, kastrat: d.kastrat, siodlo_max: d.siodlo_max, cena });
            };
            const offerErrors = { 23514: 'Nazwa nie może zawierać znaków < > " / \\ & ` $, a cena musi być większa od zera.' };
            const saveOffer = () => run(async () => {
                const f = offerForm.value;
                const record = {
                    dinek: clean(f.dinek), cena: f.cena, typ: f.typ, dlc: clean(f.dlc) || null,
                    kastrat: f.kastrat || mustNeuter.value, siodlo_max: f.siodlo_max, nowosc: f.nowosc,
                    // puste pole to brak statystyki, a nie zero; mutacja 0 to brak mutacji
                    ...Object.fromEntries(COLUMNS.map(c => [c, Number.isFinite(f[c]) && (f[c] || !c.startsWith('mut_')) ? f[c] : null]))
                };
                if (!record.dinek) return say('Wpisz nazwę dino.', true);
                // Regulamin: nie wolno sprzedawać poniżej ceny minimalnej
                const checked = price.value.status === 'ok' && price.value.query === priceQuery.value ? price.value : await askPrice(priceQuery.value);
                price.value = checked;
                if (checked.status === 'ok' && record.cena < checked.min) return say(`Za tanio. Cena minimalna to ${checked.min} DD.`, true);
                if (checked.status !== 'ok' && !confirm('Nie udało się sprawdzić ceny minimalnej. Zapisać ofertę mimo to?')) return;
                const saved = await must(f.id ? db.from('oferty').update(record).eq('id', f.id).select('id') : db.from('oferty').insert(record).select('id'));
                await reloadOffers();
                if (!saved.length) return say('Tej oferty nie udało się zmienić. Mogła zostać w międzyczasie usunięta.', true);
                offerForm.value = null;
                say('Zapisano w sklepiku.');
            }, offerErrors);
            const removeOffer = o => {
                if (!confirm(`Usunąć ze sklepiku ofertę ${o.dinek} za ${o.cena} DD?`)) return;
                run(async () => { await must(db.from('oferty').delete().eq('id', o.id)); await reloadOffers(); say('Usunięto ze sklepiku.'); });
            };

            // Połączenie przysłane z łącznika przyciskiem „Do sklepiku”
            const sent = sessionStorage.getItem('haluszki_do_sklepiku');
            if (sent) {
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
                    { 23503: 'Na liście są dino tego gatunku. Najpierw je usuń albo zmień im gatunek.' });
            };

            return {
                STAT_KEYS, level, isAdmin, tab, search, busy, message, dinos, shownDinos, shownSpecies, speciesNames, variantsOf,
                dinoForm, openDino, pickFirstVariant, saveDino, removeDino, importFile,
                OFFER_TYPES, offers, shownOffers, offerNames, offerForm, openOffer, offerFromDino, mustNeuter, tooCheap, priceText, saveOffer, removeOffer,
                speciesForm, openSpecies, saveSpecies, removeSpecies, icons, knownIcon
            };
        }
    }).mount('#app');
}

requireMember()
    .then(async me => startApp(me, ...await Promise.all([loadSpecies(), loadAll('dino', '*'), loadAll('oferty', '*')])))
    .catch(showBootError);
