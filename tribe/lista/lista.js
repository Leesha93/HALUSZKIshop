// Wspólna lista dino tribu, oferty sklepiku (tabela `oferty`, ta sama, którą czyta sklepik) oraz słownik gatunków. Oferty zmienia każdy z tribu. Gatunki może dodać każdy, zmienia i usuwa je admin (pilnuje tego baza).
const COLUMNS = STAT_KEYS.flatMap(k => [k.toLowerCase(), 'mut_' + k.toLowerCase()]);
const OFFER_TYPES = ['gryzak', 'wodny', 'zbieracz', 'latacz', 'pet']; // jak w tabeli `oferty`
const level = d => 1 + COLUMNS.reduce((sum, c) => sum + (Number(d[c]) || 0), 0);
const clean = s => String(s || '').trim().replace(/\s+/g, ' ').toUpperCase();

function startApp(me, speciesRows, dinoRows, offerRows) {
    const { createApp, ref, computed } = Vue;
    document.getElementById('boot').remove();

    createApp({
        setup() {
            const isAdmin = me.rola === 'admin';
            const species = ref(speciesRows);
            const dinos = ref(dinoRows);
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
            const must = async query => {
                const { data, error } = await query;
                if (error) throw error;
                return data;
            };
            const reloadDinos = async () => { dinos.value = await loadAll('dino', '*'); };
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
                run(async () => { await must(db.from('dino').delete().eq('id', d.id)); await reloadDinos(); say('Usunięto.'); });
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
                    const have = new Set(dinos.value.map(key));
                    const fresh = [], unknown = new Set();
                    let skipped = 0;
                    for (const group of groups) {
                        const specimens = Array.isArray(group?.specimens) ? group.specimens : [];
                        const g = species.value.find(x => x.gatunek === clean(group?.species) && x.wariant === clean(group?.variant));
                        if (!g) { if (specimens.length) unknown.add(`${group?.species} ${group?.variant || ''}`.trim()); continue; }
                        for (const s of specimens) {
                            const sex = clean(s.sex)[0];
                            const d = { gatunek_id: g.id, nazwa: s.name || 'Dino', plec: sex === 'M' || sex === 'F' ? sex : '', ...statColumns(s.stats, s.mut) };
                            if (have.has(key(d))) { skipped++; continue; }
                            have.add(key(d));
                            fresh.push(d);
                        }
                    }
                    if (fresh.length) await must(db.from('dino').insert(fresh));
                    await reloadDinos();
                    say(`Dodano: ${fresh.length}.` + (skipped ? ` Już były na liście: ${skipped}.` : '')
                        + (unknown.size ? ` Pominięto, bo nie ma ich w zakładce Gatunki: ${[...unknown].join(', ')}.` : ''), unknown.size > 0);
                });
            };

            // --- oferty sklepiku
            const shownOffers = computed(() => offers.value.filter(o => clean(`${o.dinek} ${o.typ}`).includes(clean(search.value)))
                .sort((a, b) => a.dinek.localeCompare(b.dinek) || a.cena - b.cena));
            const offerNames = computed(() => [...new Set(offers.value.map(o => o.dinek))].sort());
            const openOffer = o => {
                offerForm.value = {
                    id: o?.id, dinek: o?.dinek ?? '', cena: o?.cena ?? null, typ: o?.typ ?? 'gryzak', dlc: o?.dlc ?? '',
                    kastrat: !!o?.kastrat, siodlo_max: !!o?.siodlo_max, nowosc: !!o?.nowosc,
                    ...Object.fromEntries(COLUMNS.map(c => [c, o?.[c] ?? null]))
                };
            };
            const offerErrors = { 23514: 'Nazwa nie może zawierać znaków < > " / \\ & ` $, a cena musi być większa od zera.' };
            const saveOffer = () => run(async () => {
                const f = offerForm.value;
                const record = {
                    dinek: clean(f.dinek), cena: f.cena, typ: f.typ, dlc: clean(f.dlc) || null,
                    kastrat: f.kastrat, siodlo_max: f.siodlo_max, nowosc: f.nowosc,
                    // puste pole to brak statystyki, a nie zero; mutacja 0 to brak mutacji
                    ...Object.fromEntries(COLUMNS.map(c => [c, Number.isFinite(f[c]) && (f[c] || !c.startsWith('mut_')) ? f[c] : null]))
                };
                if (!record.dinek) return say('Wpisz nazwę dino.', true);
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
                OFFER_TYPES, offers, shownOffers, offerNames, offerForm, openOffer, saveOffer, removeOffer,
                speciesForm, openSpecies, saveSpecies, removeSpecies, icons, knownIcon
            };
        }
    }).mount('#app');
}

requireMember()
    .then(async me => startApp(me, ...await Promise.all([loadSpecies(), loadAll('dino', '*'), loadAll('oferty', '*')])))
    .catch(showBootError);
