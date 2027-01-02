/**
 * HALUSZKIshop 2.0 - Ark: Survival Ascended Store & Configurator
 * Modern Vue 3 Architecture
 */

// =========================================================
// KONFIGURACJA SKALOWANIA CEN
// =========================================================
const PRICING_DATA = {
    levelScaling: [
        { lvl: 10, price: 580 },
        { lvl: 100, price: 1400 },
        { lvl: 200, price: 2570 },
        { lvl: 300, price: 4000 },
        { lvl: 400, price: 6000 },
        { lvl: 500, price: 8000 },
        { lvl: 600, price: 12000 },
        { lvl: 700, price: 16000 },
        { lvl: 800, price: 20000 },
        { lvl: 900, price: 24000 }
    ],
    mutationScaling: {
        1: [
            { pts: 10, price: 600 },
            { pts: 50, price: 3000 },
            { pts: 98, price: 5880 },
            { pts: 100, price: 6000 },
            { pts: 150, price: 7500 },
            { pts: 200, price: 9000 },
            { pts: 250, price: 10500 },
            { pts: 255, price: 10650 }
        ],
        2: [
            { pts: 20, price: 1200 },
            { pts: 100, price: 6000 },
            { pts: 196, price: 11760 },
            { pts: 200, price: 12000 },
            { pts: 300, price: 15000 },
            { pts: 400, price: 18000 },
            { pts: 500, price: 21000 },
            { pts: 510, price: 21300 }
        ],
        3: [
            { pts: 30, price: 1800 },
            { pts: 150, price: 9000 },
            { pts: 294, price: 17640 },
            { pts: 300, price: 18000 },
            { pts: 450, price: 22500 },
            { pts: 600, price: 27000 },
            { pts: 750, price: 31500 },
            { pts: 765, price: 31950 }
        ],
        4: [
            { pts: 40, price: 2400 },
            { pts: 200, price: 12000 },
            { pts: 392, price: 23520 },
            { pts: 400, price: 24000 },
            { pts: 600, price: 30000 },
            { pts: 800, price: 36000 },
            { pts: 1000, price: 42000 },
            { pts: 1020, price: 42600 }
        ],
        5: [
            { pts: 50, price: 3000 },
            { pts: 250, price: 15000 },
            { pts: 490, price: 29400 },
            { pts: 500, price: 30000 },
            { pts: 750, price: 37500 },
            { pts: 1000, price: 45000 },
            { pts: 1250, price: 52500 },
            { pts: 1275, price: 53250 }
        ],
        6: [
            { pts: 60, price: 3600 },
            { pts: 300, price: 18000 },
            { pts: 588, price: 35280 },
            { pts: 600, price: 36000 },
            { pts: 900, price: 45000 },
            { pts: 1200, price: 54000 },
            { pts: 1500, price: 63000 },
            { pts: 1530, price: 63900 }
        ]
    }
};

// =========================================================
// DEFINICJA GŁÓWNYCH STATYSTYK
// =========================================================
const MAIN_STATS = [
    { key: 'HP', label: 'Zdrowie', img: '30px-Health.webp', filter: 'brightness(0) saturate(100%) invert(20%) sepia(85%) saturate(1612%) hue-rotate(338deg) brightness(98%) contrast(92%)', mutKey: 'mut HP' },
    { key: 'DMG', label: 'Obrażenia', img: '30px-Melee_Damage.webp', filter: 'brightness(0) saturate(100%) invert(20%) sepia(85%) saturate(4000%) hue-rotate(258deg) brightness(90%) contrast(100%)', mutKey: 'mut DMG' },
    { key: 'STAM', label: 'Stamina', img: '30px-Stamina.webp', filter: 'brightness(0) saturate(100%) invert(50%) sepia(96%) saturate(1518%) hue-rotate(11deg) brightness(94%) contrast(93%)', mutKey: 'mut STAM' },
    { key: 'WH', label: 'Waga', img: '30px-Weight.webp', filter: 'brightness(0) saturate(100%) invert(24%) sepia(93%) saturate(2251%) hue-rotate(217deg) brightness(94%) contrast(93%)', mutKey: 'mut WH' },
    { key: 'OX', label: 'Tlen', img: '30px-Oxygen.webp', filter: 'brightness(0) saturate(100%) invert(44%) sepia(83%) saturate(1759%) hue-rotate(162deg) brightness(90%) contrast(98%)', mutKey: 'mut OX' },
    { key: 'FOOD', label: 'Jedzenie', img: '30px-Food.webp', filter: 'brightness(0) saturate(100%) invert(35%) sepia(76%) saturate(464%) hue-rotate(93deg) brightness(92%) contrast(89%)', mutKey: 'mut FOOD' }
];

// =========================================================
// POMOCNIKI
// =========================================================
const interpolate = (table, key, target) => {
    if (!table || table.length === 0) return 0;
    if (target <= table[0][key]) return table[0].price;
    if (target >= table[table.length - 1][key]) {
        if (table.length >= 2) {
            const last = table[table.length - 1];
            const prev = table[table.length - 2];
            const slope = (last.price - prev.price) / (last[key] - prev[key]);
            return last.price + (target - last[key]) * slope;
        }
        return table[table.length - 1].price;
    }
    for (let i = 0; i < table.length - 1; i++) {
        const start = table[i];
        const end = table[i + 1];
        if (target >= start[key] && target <= end[key]) {
            const ratio = (target - start[key]) / (end[key] - start[key]);
            return start.price + ratio * (end.price - start.price);
        }
    }
    return 0;
};

const formatPrice = (p) => {
    if (p === null || p === undefined) return "0";
    const num = typeof p === 'number' ? p : parseInt(String(p).replace(/\s/g, ''), 10);
    if (isNaN(num)) return "0";
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
};

const translateType = (typ) => {
    const types = {
        'gryzak': 'Bojowy',
        'latacz': 'Latający',
        'zbieracz': 'Użytkowy',
        'wodny': 'Wodny',
        'pet': 'Towarzysz'
    };
    return types[typ] || typ || 'Stworzenie';
};

const translateDLC = (dlc) => {
    if (!dlc) return "";
    const dlcMap = {
        'LC': 'Lost Colony',
        'FT': 'Fantastic Tames',
        'ToF': 'Tides of Fortune',
        'AST': 'Astraeos',
        'DT': 'Dragontopia'
    };
    return dlcMap[dlc] || dlc;
};

// Długość, pod którą dobierana jest czcionka nazwy na karcie: najdłuższe słowo, a z literą wariantu („S”) cała linia
const fitLength = (label, name) => {
    const longest = Math.max(...name.split(/\s+/).map(w => w.length));
    return label.length === 1 ? Math.max(longest, name.length + 2) : longest;
};

// Wyszukiwarka: słowa w dowolnej kolejności, także "s rex", "tek giga" i pełne nazwy DLC
const matchesSearch = (dino, query) => {
    const words = query.toLowerCase().split(/[\s\-]+/).filter(Boolean);
    const { label, name } = splitVariant(dino.name);
    const text = [dino.name, label, name, translateType(dino.typ), dino.dlc, translateDLC(dino.dlc)].join(' ').toLowerCase();
    const tokens = text.split(/[\s\-]+/);
    // Pojedyncza litera obok innych słów to wariant (S, X, R), więc musi być osobnym słowem
    return words.every(w => w.length === 1 && words.length > 1 ? tokens.includes(w) : text.includes(w));
};

// =========================================================
// APLIKACJA VUE 3
// =========================================================
const { createApp, ref, computed, onMounted, watch, nextTick } = Vue;

createApp({
    setup() {
        // --- Stan podstawowy ---
        const rawData = ref([]);
        const iconList = ref([]);
        const searchQuery = ref("");
        const selectedCategory = ref(null);
        const sortBy = ref("alpha"); // 'alpha' | 'lvl' | 'price_asc' | 'price_desc'
        const maxPriceFilter = ref(50000);
        const isLoading = ref(true);
        const toast = ref({ show: false, message: "" });
        
        // --- Stan wybranego dinozaura ---
        const selectedDinoName = ref("");
        const preferredBaseIndex = ref(0);
        const selectedMutations = ref({});
        const isKastratSelected = ref(false);
        const selectedSex = ref(null); // 'samiec' | 'samica' | null (domyślnie odznaczony)
        const selectedAge = ref(null); // 'dorosly' | 'wyklucie' | null (domyślnie odznaczony)
        const isMobileSummaryOpen = ref(false);
        const showPriceFilterModal = ref(false);

        const mainStats = MAIN_STATS;

        // --- Przetwarzanie bazy danych dinozaurów ---
        const processedData = computed(() => {
            const groups = {};
            // Gatunek z ofertami w kilku kategoriach (np. wodny i towarzysz) ma osobną kartę na każdą
            const types = {};
            rawData.value.forEach(item => (types[item.DINEK] ||= new Set()).add(item.typ));
            rawData.value.forEach(item => {
                const name = item.DINEK;
                if (!name) return;
                const split = types[name].size > 1;
                const key = split ? `${name}|${item.typ}` : name;
                
                if (!groups[key]) {
                    groups[key] = {
                        key: key,
                        name: name,
                        split: split,
                        typ: item.typ,
                        variants: [],
                        maxBaseLevel: 0,
                        minBasePrice: Infinity,
                        maxBasePrice: 0,
                        representativeStats: {},
                        hasMutations: false,
                        hasSaddle: false,
                        isNew: false,
                        dlc: item.DLC || ""
                    };
                }
                groups[key].variants.push(item);
                if (!groups[key].dlc && item.DLC) groups[key].dlc = item.DLC;

                // Oznaczenie NOWOŚĆ
                const checkCsvVal = (key) => {
                    for (const k of Object.keys(item)) {
                        if (k.trim().toUpperCase() === key.toUpperCase()) {
                            const val = String(item[k] || '').trim().toUpperCase();
                            if (val === 'X' || val === '1' || val === 'TAK' || val === 'TRUE') return true;
                        }
                    }
                    return false;
                };
                if (checkCsvVal('NOWOSC') || checkCsvVal('NOWOŚĆ') || checkCsvVal('NEW')) {
                    groups[key].isNew = true;
                }

                if (item['SIODLO MAX'] === 'X' || item['SIODLO MAX'] === 'x') {
                    groups[key].hasSaddle = true;
                }

                const mutSum = mainStats.reduce((sum, s) => sum + (parseInt(item[s.mutKey]) || 0), 0);
                const baseLvl = (parseInt(item.LVL) || 0) - mutSum;

                if (mutSum > 0) groups[key].hasMutations = true;

                const c = item.CENA ? parseInt(item.CENA.replace(/\s/g, '')) : 0;
                if (!isNaN(c) && c > 0) {
                    // Tylko warianty bazowe (bez mutacji) definiują zakres cen bazowych stworzenia
                    if (mutSum === 0) {
                        if (c < groups[key].minBasePrice) groups[key].minBasePrice = c;
                        if (c > groups[key].maxBasePrice) groups[key].maxBasePrice = c;
                    } else if (groups[key].minBasePrice === Infinity) {
                        groups[key].minBasePrice = c;
                        groups[key].maxBasePrice = c;
                    }
                }

                if (mutSum === 0) {
                    if (baseLvl >= groups[key].maxBaseLevel) {
                        groups[key].maxBaseLevel = baseLvl;
                        const stats = {};
                        mainStats.forEach(s => stats[s.key] = parseInt(item[s.key]) || 0);
                        groups[key].representativeStats = stats;
                    }
                }
            });

            return Object.values(groups).map(g => {
                if (g.minBasePrice === Infinity) g.minBasePrice = 0;
                return g;
            }).sort((a, b) => a.name.localeCompare(b.name));
        });

        // Maksymalna cena dla bazy bez uwzględniania ceny mutacji
        const maxAvailablePrice = computed(() => {
            if (!processedData.value || processedData.value.length === 0) return 16000;
            const maxBase = Math.max(...processedData.value.map(d => d.maxBasePrice || d.minBasePrice || 0));
            return maxBase > 0 ? maxBase : 16000;
        });

        // Skrajne położenie suwaka (krok 500) = brak limitu ceny
        const priceSliderTop = computed(() => Math.max(500, Math.floor(maxAvailablePrice.value / 500) * 500));

        // --- Filtrowanie i sortowanie katalogu ---
        const filteredDinos = computed(() => {
            let list = [...processedData.value];

            // 1. Wyszukiwarka
            if (searchQuery.value.trim()) {
                list = list.filter(d => matchesSearch(d, searchQuery.value));
            }

            // 2. Kategoria
            if (selectedCategory.value) {
                if (selectedCategory.value === 'new') {
                    list = list.filter(d => d.isNew);
                } else if (selectedCategory.value === 'mutated') {
                    list = list.filter(d => d.hasMutations);
                } else {
                    list = list.filter(d => (d.typ || '').toLowerCase() === selectedCategory.value.toLowerCase());
                }
            }

            // 3. Cena maksymalna
            if (maxPriceFilter.value < priceSliderTop.value) {
                list = list.filter(d => d.minBasePrice <= maxPriceFilter.value);
            }

            // 4. Sortowanie
            if (sortBy.value === 'lvl') {
                list.sort((a, b) => (b.maxBaseLevel || 0) - (a.maxBaseLevel || 0));
            } else if (sortBy.value === 'price_asc') {
                list.sort((a, b) => (a.minBasePrice || 0) - (b.minBasePrice || 0));
            } else if (sortBy.value === 'price_desc') {
                list.sort((a, b) => (b.maxBasePrice || 0) - (a.maxBasePrice || 0));
            } else {
                list.sort((a, b) => a.name.localeCompare(b.name));
            }

            return list;
        });

        // --- Szczegóły aktualnie wybranego dinozaura ---
        const selectedDino = computed(() => {
            if (!selectedDinoName.value) return null;
            return processedData.value.find(d => d.key === selectedDinoName.value) || null;
        });

        // Warianty czystej bazy (bez mutacji)
        const baseVariants = computed(() => {
            if (!selectedDino.value) return [];
            const bases = selectedDino.value.variants.filter(v => mainStats.every(s => !(v[s.mutKey] && v[s.mutKey] !== '')));
            return bases.length > 0 ? bases : [selectedDino.value.variants[0]];
        });

        const activeBase = computed(() => {
            if (!baseVariants.value || baseVariants.value.length === 0) return null;
            return baseVariants.value[preferredBaseIndex.value] || baseVariants.value[0];
        });

        const baseLevel = computed(() => {
            if (!activeBase.value) return 0;
            const mutSum = mainStats.reduce((sum, s) => sum + (parseInt(activeBase.value[s.mutKey]) || 0), 0);
            return (parseInt(activeBase.value.LVL) || 0) - mutSum;
        });

        // Dostępne poziomy mutacji dla wybranej statystyki u danego stworzenia
        const availableMutations = (statKey) => {
            if (!selectedDino.value) return [];
            const mutKey = 'mut ' + statKey;
            const set = new Set();
            selectedDino.value.variants.forEach(v => {
                if (v[mutKey] && v[mutKey] !== '') set.add(v[mutKey]);
            });
            return Array.from(set).sort((a, b) => parseInt(a) - parseInt(b));
        };

        // Gotowe pakiety z katalogu (Presety z bazy danych)
        const readyPresets = computed(() => {
            if (!selectedDino.value) return [];
            return selectedDino.value.variants.map((v, idx) => {
                const mutSum = mainStats.reduce((sum, s) => sum + (parseInt(v[s.mutKey]) || 0), 0);
                const isPureBase = mutSum === 0;
                
                const activeMuts = [];
                mainStats.forEach(s => {
                    const val = parseInt(v[s.mutKey]) || 0;
                    if (val > 0) activeMuts.push(`${s.label}: +${val}`);
                });

                let label = isPureBase ? `Czysta Baza (${v.LVL} LVL)` : `Zestaw ${v.LVL} LVL (+${mutSum} mut)`;
                const isKastrat = String(v.KASTRAT || '').toUpperCase() === 'KASTRAT';

                const perStat = mainStats.map(s => parseInt(v[s.mutKey]) || 0).filter(n => n > 0);
                const allSame = perStat.length > 1 && perStat.every(n => n === perStat[0]);
                const shortDesc = perStat.length === 0 ? 'Baza wyjściowa bez mutacji'
                    : (allSame ? `${perStat.length} staty × +${perStat[0]}` : activeMuts.join(', '));

                return {
                    variantIndex: idx,
                    shortDesc,
                    raw: v,
                    lvl: v.LVL,
                    mutSum,
                    isPureBase,
                    label,
                    activeMutsDesc: activeMuts.length > 0 ? activeMuts.join(', ') : 'Baza wyjściowa bez mutacji',
                    price: parseInt(String(v.CENA || '0').replace(/\s/g, '')) || 0,
                    isKastrat
                };
            });
        });

        // Dopasowanie do konkretnego wiersza CSV
        const bestMatchVariant = computed(() => {
            if (!selectedDino.value || !activeBase.value) return null;
            return selectedDino.value.variants.find(v => {
                const vMutSum = mainStats.reduce((sum, s) => sum + (parseInt(v[s.mutKey]) || 0), 0);
                const vBaseLvl = (parseInt(v.LVL) || 0) - vMutSum;
                if (vBaseLvl !== baseLevel.value) return false;
                return mainStats.every(s => String(v[s.mutKey] || '') === String(selectedMutations.value[s.mutKey] || ''));
            }) || null;
        });

        const isExactPresetActive = computed(() => {
            return bestMatchVariant.value !== null;
        });

        const selectionMutationTotal = computed(() => {
            let total = 0;
            mainStats.forEach(s => total += (parseInt(selectedMutations.value[s.mutKey]) || 0));
            return total;
        });

        const calculatedLevel = computed(() => {
            if (!selectedDino.value) return 0;
            return baseLevel.value + selectionMutationTotal.value;
        });

        // Zasady kastracji: jeśli którakolwiek mutacja ma >=100 pkt lub wiersz katalogu to wymusza
        const isKastratRequired = computed(() => {
            if (bestMatchVariant.value?.KASTRAT) return true;
            return mainStats.some(s => (parseInt(selectedMutations.value[s.mutKey]) || 0) >= 100);
        });

        const isKastratActive = computed(() => {
            return isKastratRequired.value || isKastratSelected.value;
        });

        // --- Logika kalkulacji cen ---
        const pricingInfo = computed(() => {
            if (!selectedDino.value) return { baseSpeciesPrice: 10000, multiplier: 1 };
            const fullName = selectedDino.value.name.toUpperCase();
            let species = "";
            let variant = "";

            const speciesBase = (typeof DINO_REGISTRY !== 'undefined') ? DINO_REGISTRY : {};
            const sortedKeys = Object.keys(speciesBase).sort((a, b) => b.length - a.length);
            const foundSpeciesKey = sortedKeys.find(k => fullName.startsWith(k));

            if (foundSpeciesKey) {
                species = foundSpeciesKey;
                variant = fullName.substring(species.length).replace(/^[- ]+/, '').trim();
            } else {
                const parts = fullName.split('-');
                species = parts[0].trim();
                variant = parts.slice(1).join('-').trim();
            }

            const entry = speciesBase[species];
            let baseSpeciesPrice = 10000;
            if (entry) {
                baseSpeciesPrice = entry.base || (entry.variants && (entry.variants['(DLC)'] || entry.variants['DLC'])) || 10000;
                if (variant && entry.variants) {
                    if (entry.variants[variant]) {
                        baseSpeciesPrice = entry.variants[variant];
                    } else {
                        const vClean = variant.replace(/[- ]/g, '').toUpperCase();
                        // Najpierw te same słowa w innej kolejności (np. "FIRE-S" = "S-FIRE"), dopiero potem dopasowanie częściowe
                        const wordKey = (v) => v.toUpperCase().split(/[- ]+/).filter(Boolean).sort().join(' ');
                        const sameWords = Object.keys(entry.variants).find(v => wordKey(v) === wordKey(variant));
                        const foundVar = sameWords || Object.keys(entry.variants).find(v => {
                            const vKeyClean = v.toUpperCase().replace(/[- ]/g, '');
                            return vClean === vKeyClean || vClean.includes(vKeyClean) || vKeyClean.includes(vClean);
                        });
                        if (foundVar) baseSpeciesPrice = entry.variants[foundVar];
                    }
                }
            }
            return { baseSpeciesPrice, multiplier: baseSpeciesPrice / 10000 };
        });

        const calculatedPrice = computed(() => {
            const info = pricingInfo.value;
            const multiplier = info.multiplier || 1;
            const totalLvl = calculatedLevel.value || 0;
            const totalMut = selectionMutationTotal.value;
            const baseLvlActual = Math.max(0, totalLvl - totalMut);

            const levelPrice10k = interpolate(PRICING_DATA.levelScaling, 'lvl', baseLvlActual);
            const levelPriceSug10k = levelPrice10k * 1.2;

            let mutPrice10k = 0;
            const activeStatCount = mainStats.filter(s => selectedMutations.value[s.mutKey]).length;
            if (activeStatCount > 0 && totalMut > 0) {
                const scaling = PRICING_DATA.mutationScaling;
                const targetScaling = scaling[activeStatCount] || scaling[Math.min(activeStatCount, 6)] || scaling[4];
                if (targetScaling) {
                    mutPrice10k = interpolate(targetScaling, 'pts', totalMut);
                }
            }
            const mutPriceSug10k = mutPrice10k * 1.2;

            const minTotal = Math.ceil(((levelPrice10k + mutPrice10k) * multiplier) / 100) * 100;
            const sugTotal = Math.ceil(((levelPriceSug10k + mutPriceSug10k) * multiplier) / 100) * 100;

            let finalPrice = minTotal;
            if (isKastratSelected.value && !isKastratRequired.value) {
                finalPrice = Math.ceil((minTotal * 0.8) / 100) * 100;
            }

            return { min: minTotal, sug: sugTotal, final: finalPrice };
        });

        // Cena wariantu spoza listy. Gigadesmo (decyzja tribu): cena sugerowana, a przy dobrowolnym kastracie
        // cena minimalna bez rabatu, bo tyle kalkulator serwera sugeruje za kastrata.
        const customVariantPrice = neutered => {
            const { min, sug } = calculatedPrice.value;
            if (selectedDino.value.name.toUpperCase().startsWith('GIGADESMODUS')) return neutered ? min : sug;
            return customPrice(neutered ? Math.ceil((min * 0.8) / 100) * 100 : min);
        };

        // Przy Gigadesmo custom rabat za kastrata to nie równe 20%, więc nie podajemy procentu
        const kastratPercent = computed(() => selectedDino.value && selectedDino.value.name.toUpperCase().startsWith('GIGADESMODUS') && !bestMatchVariant.value ? '' : ' -20%');

        const displayPrice = computed(() => {
            if (!selectedDino.value) return { min: 0, sug: 0, final: 0, isCustom: false };

            let minVal = 0;
            let sugVal = 0;
            let finalVal = 0;
            let isCustom = false;

            const match = bestMatchVariant.value;
            if (match) {
                minVal = parseInt(String(match.CENA || '0').replace(/\s/g, '')) || 0;
                sugVal = Math.ceil((minVal * 1.2) / 100) * 100;
                
                // Rabat tylko za dobrowolną kastrację (nie przy 100+ pkt mutacji ani gdy wymaga jej katalog)
                if (isKastratSelected.value && !isKastratRequired.value) {
                    finalVal = Math.ceil((minVal * 0.8) / 100) * 100;
                } else {
                    finalVal = minVal;
                }
                isCustom = false;
            } else {
                minVal = sugVal = finalVal = customVariantPrice(isKastratSelected.value && !isKastratRequired.value);
                isCustom = true;
            }

            return {
                min: minVal,
                sug: sugVal,
                final: finalVal,
                isCustom
            };
        });

        const kastratDiscount = computed(() => {
            if (!isKastratActive.value || isKastratRequired.value) return 0;
            const match = bestMatchVariant.value;
            if (match) {
                const base = parseInt(String(match.CENA || '0').replace(/\s/g, '')) || 0;
                return base - Math.ceil((base * 0.8) / 100) * 100;
            } else {
                return customVariantPrice(false) - customVariantPrice(true);
            }
        });

        // --- Obsługa statystyk ---
        const getStatValue = (stat) => {
            const v = bestMatchVariant.value;
            let baseVal = 0, mutVal = 0;
            if (!v) {
                const baseV = activeBase.value || selectedDino.value?.variants[0];
                baseVal = baseV ? (parseInt(baseV[stat.key]) || 0) : 0;
                mutVal = parseInt(selectedMutations.value[stat.mutKey]) || 0;
            } else {
                baseVal = parseInt(v[stat.key]) || 0;
                mutVal = parseInt(v[stat.mutKey]) || 0;
            }
            return { base: baseVal, mut: mutVal, sum: baseVal + mutVal };
        };

        const setStatMutation = (statKey, val) => {
            const mutKey = 'mut ' + statKey;
            if (val === null || val === undefined || val === 0 || val === '0') {
                delete selectedMutations.value[mutKey];
            } else if (selectedMutations.value[mutKey] === String(val)) {
                // Odkliknięcie jeśli już wybrane
                delete selectedMutations.value[mutKey];
            } else {
                selectedMutations.value[mutKey] = String(val);
            }
        };

        const applyPreset = (preset) => {
            const raw = preset.raw;
            // Ustaw odpowiednią bazę jeśli różni się poziomem
            const mutSum = mainStats.reduce((sum, s) => sum + (parseInt(raw[s.mutKey]) || 0), 0);
            const targetBaseLvl = (parseInt(raw.LVL) || 0) - mutSum;
            
            const bIdx = baseVariants.value.findIndex(b => parseInt(b.LVL) === targetBaseLvl);
            if (bIdx !== -1) {
                preferredBaseIndex.value = bIdx;
            }

            // Ustaw mutacje
            const newMuts = {};
            mainStats.forEach(s => {
                if (raw[s.mutKey] && raw[s.mutKey] !== '') {
                    newMuts[s.mutKey] = String(raw[s.mutKey]);
                }
            });
            selectedMutations.value = newMuts;

            // Ustaw status kastracji
            // Kastrat wynika z wiersza katalogu (isKastratRequired) – nie zapisujemy go jako ręcznego wyboru
            isKastratSelected.value = false;
        };

        const toggleKastrat = () => {
            if (!isKastratRequired.value) {
                isKastratSelected.value = !isKastratSelected.value;
            }
        };

        const toggleSex = (val) => {
            selectedSex.value = selectedSex.value === val ? null : val;
        };

        const toggleAge = (val) => {
            selectedAge.value = selectedAge.value === val ? null : val;
        };

        const resetConfig = () => {
            selectedMutations.value = {};
            isKastratSelected.value = false;
            selectedSex.value = null;
            selectedAge.value = null;
            preferredBaseIndex.value = 0;
            showToast("Zresetowano konfigurację");
        };

        const onSearchInput = () => {
            if (selectedDinoName.value) {
                selectedDinoName.value = "";
                listScroll = 0; // nowe wyszukiwanie zaczyna się od góry
                updateUrl();
            }
        };

        const resetAllFilters = () => {
            searchQuery.value = "";
            selectedCategory.value = null;
            maxPriceFilter.value = maxAvailablePrice.value;
        };

        // --- Ikony i obrazy ---
        const getDinoImg = (name) => {
            if (!name) return null;
            let cleanName = name.split('-')[0].trim().toUpperCase();
            const suffixes = [' ABERRANT', ' ABBERANT', ' FIRE', ' ICE', ' POISON', ' LIGHTNING', ' X', ' R', ' S', ' ZOMBIE'];
            for (const suffix of suffixes) {
                if (cleanName.endsWith(suffix)) {
                    cleanName = cleanName.replace(suffix, '').trim();
                }
            }

            if (typeof ICON_MAPPING !== 'undefined' && ICON_MAPPING[cleanName]) {
                return ICON_MAPPING[cleanName];
            }

            const searchName = cleanName.replace(/\s/g, '').toLowerCase();
            return iconList.value.find(f => {
                const fileBase = f.split('.')[0].replace(/_/g, '').toLowerCase();
                return fileBase === searchName || fileBase.startsWith(searchName);
            }) || null;
        };

        // --- Nawigacja i URL (/d/<slug>/ + konfiguracja w hashu, jak w obecnym sklepie) ---
        const VOWELS = new Set(['a', 'e', 'i', 'o', 'u', 'y']);
        const SPECIAL_OVERRIDES = { 'MEGALOCEROS': 'jelen' };
        const dinoToSlugMap = ref({});
        const slugToDinoMap = ref({});
        let isApplyingUrl = false;

        const initDinoSlugs = (dinos) => {
            const list = [...new Set(dinos.map(d => d.name))].map(name => {
                if (SPECIAL_OVERRIDES[name]) return { original: name, fixedSlug: SPECIAL_OVERRIDES[name] };
                let clean = name.toUpperCase().replace(/\s+/g, ' ').trim();
                let suffix = '';
                if (clean.includes('-TEK')) { suffix = '-tek'; clean = clean.replace('-TEK', ''); }
                else if (clean.endsWith(' ABERRANT') || clean.endsWith(' ABBERANT')) { suffix = '-ab'; clean = clean.replace(/ AB+ERRANT/, ''); }
                else if (clean.includes('-S') || clean.endsWith(' - S')) { suffix = '-s'; clean = clean.replace(/-S| - S/, ''); }
                else if (clean.includes('-X')) { suffix = '-x'; clean = clean.replace('-X', ''); }
                const words = clean.trim().split(/[\s-]+/).filter(Boolean);
                if (words.length >= 2) {
                    if (words[0] === 'WYVERN') return { original: name, baseCandidate: 'wyv-' + words[1].toLowerCase(), suffix };
                    return { original: name, baseCandidate: words[0][0].toLowerCase() + '-' + words[1].toLowerCase(), suffix };
                }
                const word = words[0].toLowerCase();
                const cutoffs = [];
                for (let i = 3; i < word.length; i++) if (VOWELS.has(word[i])) cutoffs.push(word.substring(0, i + 1));
                const ideal = word.startsWith('megalosaurus') ? 'megalo' : (cutoffs.find(c => c.length >= 4 && c.length <= 6) || cutoffs[0] || word.substring(0, 5));
                return { original: name, word, ideal, suffix, cutoffs };
            });
            const candOf = (o) => o.fixedSlug || (o.baseCandidate ? o.baseCandidate + o.suffix : o.ideal + o.suffix);
            const s2d = {}, d2s = {};
            list.forEach((item, i) => {
                if (item.fixedSlug) { s2d[item.fixedSlug] = item.original; d2s[item.original] = item.fixedSlug; return; }
                let candidate = candOf(item);
                if (list.some((o, idx) => idx !== i && candOf(o) === candidate)) {
                    let found = false;
                    for (const c of (item.cutoffs || [])) {
                        const cand = c + item.suffix;
                        if (!list.some((o, idx) => idx !== i && candOf(o) === cand)) { candidate = cand; found = true; break; }
                    }
                    if (!found && item.word) {
                        for (let l = 4; l <= item.word.length; l++) {
                            const cand = item.word.substring(0, l) + item.suffix;
                            if (!list.some((o, idx) => idx !== i && o.word && o.word.startsWith(item.word.substring(0, l)) && o.suffix === item.suffix)) { candidate = cand; break; }
                        }
                    }
                }
                s2d[candidate] = item.original;
                d2s[item.original] = candidate;
            });
            // Rozdzielone karty: jedna zachowuje dotychczasowy adres, pozostałe dostają dopisek kategorii (np. -pet)
            const cards = {}, cardSlugs = {};
            dinos.forEach(d => {
                const rank = t => ['gryzak', 'latacz', 'zbieracz', 'wodny', 'pet'].indexOf(t);
                const first = dinos.filter(o => o.name === d.name).sort((a, b) => rank(a.typ) - rank(b.typ))[0];
                const slug = d === first ? d2s[d.name] : `${d2s[d.name]}-${d.typ}`;
                cards[d.key] = slug;
                cardSlugs[slug] = d.key;
            });
            dinoToSlugMap.value = cards;
            slugToDinoMap.value = cardSlugs;
        };

        const slugOf = (name) => dinoToSlugMap.value[name] || name.toLowerCase().replace(/[\s_]+/g, '-');
        const isFileProto = () => window.location.protocol === 'file:';

        const getBasePath = () => {
            let p = window.location.pathname;
            p = p.replace(/\/d\/.*$/, '/').replace(/\/index\.html$/, '/');
            return p.endsWith('/') ? p : p + '/';
        };

        const parseUrlParams = () => {
            let hash = (window.location.hash || '').replace(/^#/, '');
            let dinoQuery = '';
            const m = window.location.pathname.match(/\/d\/([^/]+)/);
            if (m && !isFileProto()) dinoQuery = decodeURIComponent(m[1]);
            if (!hash && !dinoQuery) return null;
            let baseIndex = 0, isKastrat = false;
            const mutations = {};
            const segments = hash.split('/').filter(Boolean);
            segments.forEach((raw, i) => {
                const seg = decodeURIComponent(raw).toLowerCase();
                if (i === 0 && !dinoQuery) { dinoQuery = seg; return; }
                const b = seg.match(/^b(\d+)$/);
                if (b) { baseIndex = parseInt(b[1], 10); return; }
                let hasMut = false;
                seg.split('-').forEach(chunk => {
                    const mm = chunk.match(/^(hp|stam|wh|dmg|ox|food)(\d+)$/);
                    if (mm) { mutations['mut ' + mm[1].toUpperCase()] = mm[2]; hasMut = true; }
                });
                if (hasMut) return;
                if (/^k$/.test(seg)) isKastrat = true;
            });
            return { dinoQuery, baseIndex, mutations, isKastrat };
        };

        const setHistory = (url, push) => {
            try { push ? history.pushState(null, '', url) : history.replaceState(null, '', url); }
            catch (e) { try { if (url.startsWith('#')) window.location.hash = url; } catch (e2) {} }
        };

        const buildConfigSegments = () => {
            const segments = [];
            if (preferredBaseIndex.value > 0) segments.push('b' + preferredBaseIndex.value);
            const mutParts = [];
            mainStats.forEach(st => {
                const v = selectedMutations.value[st.mutKey];
                if (v !== undefined && v !== null && v !== '') mutParts.push(st.key.toLowerCase() + v);
            });
            if (mutParts.length) segments.push(mutParts.join('-'));
            const flags = isKastratSelected.value ? 'k' : '';
            if (flags) segments.push(flags);
            return segments;
        };

        const updateUrl = (isNewDino = false) => {
            if (isApplyingUrl || isLoading.value) return;
            const originalTitle = 'HALUSZKIshop — Sklepik Stworzeń ARK | Mroczne Zakamarki';
            if (!selectedDinoName.value) {
                document.title = originalTitle;
                if (isFileProto()) { if (window.location.hash) setHistory(window.location.pathname, false); }
                else if (window.location.pathname !== getBasePath() || window.location.hash || window.location.search) setHistory(getBasePath(), false);
                return;
            }
            document.title = `${selectedDino.value?.name} | HALUSZKIshop`;
            const segments = buildConfigSegments();
            const slug = slugOf(selectedDinoName.value);
            const target = isFileProto()
                ? '#' + slug + (segments.length ? '/' + segments.join('/') : '')
                : getBasePath() + 'd/' + slug + '/' + (segments.length ? '#' + segments.join('/') : '');
            const current = isFileProto() ? window.location.hash : window.location.pathname + window.location.hash;
            if (current !== target) setHistory(target, isNewDino);
        };

        const applyStateFromUrl = () => {
            const parsed = parseUrlParams();
            if (!parsed || !parsed.dinoQuery) {
                if (selectedDinoName.value) {
                    isApplyingUrl = true;
                    selectedDinoName.value = "";
                    resetSelection();
                    nextTick(() => { isApplyingUrl = false; });
                }
                return;
            }
            const q = parsed.dinoQuery.trim().toLowerCase();
            let matched = slugToDinoMap.value[q] || null;
            if (!matched) {
                const found = processedData.value.find(d => {
                    const n = d.name.toLowerCase();
                    return n === q || n.replace(/[\s\-_]/g, '') === q.replace(/[\s\-_]/g, '');
                });
                if (found) matched = found.key;
            }
            const dino = matched && processedData.value.find(d => d.key === matched);
            if (!dino) return;

            isApplyingUrl = true;
            selectedDinoName.value = dino.key;
            resetSelection();
            const bases = dino.variants.filter(v => mainStats.every(st => !(v[st.mutKey] && v[st.mutKey] !== '')));
            if (parsed.baseIndex > 0 && parsed.baseIndex < bases.length) preferredBaseIndex.value = parsed.baseIndex;
            if (parsed.isKastrat) isKastratSelected.value = true;
            const newMuts = {};
            mainStats.forEach(st => {
                const val = parsed.mutations[st.mutKey];
                if (val) newMuts[st.mutKey] = String(val).trim();
            });
            selectedMutations.value = newMuts;
            document.title = `${dino.name} | HALUSZKIshop`;
            nextTick(() => { isApplyingUrl = false; });
        };

        const handleUrlChange = () => applyStateFromUrl();

        const resetSelection = () => {
            preferredBaseIndex.value = 0;
            selectedMutations.value = {};
            isKastratSelected.value = false;
            selectedSex.value = null;
            selectedAge.value = null;
        };

        // Miejsce na liście, do którego wraca „Powrót do katalogu” i przycisk wstecz
        let listScroll = 0;
        if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
        // Zapis przed przerysowaniem, powrót dopiero gdy lista jest już na ekranie
        watch(selectedDinoName, (now, before) => { if (!before && now) listScroll = window.scrollY; }, { flush: 'sync' });
        watch(selectedDinoName, (now, before) => { if (before && !now) window.scrollTo({ top: listScroll, behavior: 'instant' }); }, { flush: 'post' });

        const selectDino = (name) => {
            isApplyingUrl = true;
            selectedDinoName.value = name;
            resetSelection();
            isApplyingUrl = false;
            window.scrollTo({ top: 0, behavior: 'smooth' });
            updateUrl(true);
        };

        const goHome = () => {
            isApplyingUrl = true;
            selectedDinoName.value = "";
            resetSelection();
            isApplyingUrl = false;
            updateUrl(false);
        };

        const tribeEntry = useTribeEntry();

        // --- Koszyk ---
        const koszyk = useKoszyk({ showToast: msg => showToast(msg), formatPrice });
        const addSelectedToCart = () => {
            if (!selectedDino.value) return;
            koszyk.addToCart(currentItem());
        };
        const currentItem = () => {
            const p = displayPrice.value;
            const mut = {};
            mainStats.forEach(s => mut[s.key] = parseInt(selectedMutations.value[s.mutKey]) || 0);
            return {
                dino: selectedDino.value.name,
                // Tylko przy rozdzielonych kartach: która kategoria (a więc który cennik)
                typ: selectedDino.value.split ? selectedDino.value.typ : undefined,
                baza: baseLevel.value,
                lvl: calculatedLevel.value,
                mut,
                kastrat: isKastratActive.value,
                plec: selectedSex.value,
                wiek: selectedAge.value,
                min: p.final,
                sug: p.final,
                custom: p.isCustom,
                kastratWym: isKastratRequired.value,
                url: isFileProto() ? window.location.href : `https://leesha93.github.io/HALUSZKIshop/d/${slugOf(selectedDinoName.value)}/${buildConfigSegments().length ? '#' + buildConfigSegments().join('/') : ''}`
            };
        };

        // --- Eksport zamówienia do Discorda ---
        const copyOrder = () => {
            if (!selectedDino.value) return;

            const item = currentItem();
            const text = [ORDER_HEADER, ORDER_LINE, orderBlock(item), ORDER_LINE, orderCode([item])].join('\n');

            navigator.clipboard.writeText(text.trim()).then(() => {
                showToast("Skopiowano zamówienie na Discord!");
            }).catch(() => {
                showToast("Błąd kopiowania. Zezwól przeglądarce na dostęp do schowka.");
            });
        };

        const copyLink = () => {
            const url = window.location.href;
            navigator.clipboard.writeText(url).then(() => {
                showToast("Skopiowano link do schowka!");
            });
        };

        const showToast = (msg) => {
            toast.value = { show: true, message: msg };
            refreshIcons();
            setTimeout(() => { toast.value.show = false; }, 3200);
        };

        const refreshIcons = () => {
            nextTick(() => {
                if (typeof lucide !== 'undefined') lucide.createIcons();
            });
        };

        const syncHeaderHeight = () => {
            const header = document.querySelector('header');
            if (!header) return;
            const update = () => {
                document.documentElement.style.setProperty('--header-height', `${header.offsetHeight}px`);
            };
            update();
            if (typeof ResizeObserver !== 'undefined') {
                const observer = new ResizeObserver(update);
                observer.observe(header, { box: 'border-box' });
            } else {
                window.addEventListener('resize', update);
            }
        };

        const handleShopData = (data) => {
            rawData.value = data
                .filter(row => row && row.DINEK && String(row.DINEK).trim() !== "")
                .map(row => {
                    const clean = {};
                    Object.keys(row).forEach(k => clean[k.trim()] = row[k] != null ? String(row[k]).trim() : "");
                    return clean;
                });

            maxPriceFilter.value = maxAvailablePrice.value;
            initDinoSlugs(processedData.value);
            applyStateFromUrl();
            window.addEventListener('popstate', handleUrlChange);
            window.addEventListener('hashchange', handleUrlChange);

            refreshIcons();

            setTimeout(() => {
                isLoading.value = false;
                refreshIcons();
            }, 400);
        };

        // --- Inicjalizacja cyklu życia ---
        onMounted(async () => {
            try {
                syncHeaderHeight();
                iconList.value = typeof ICON_MAPPING !== 'undefined' ? Object.values(ICON_MAPPING) : [];

                // Oferty czytamy z Supabase; shop_list_data.js to kopia zapasowa z ostatniej publikacji
                const live = typeof fetchOffers === 'function' ? await fetchOffers() : null;
                if (live) {
                    handleShopData(live);
                    return;
                }
                if (typeof SHOP_LIST_DATA === 'undefined' || !Array.isArray(SHOP_LIST_DATA)) {
                    console.error("Brak danych SHOP_LIST_DATA z shop_list_data.js!");
                    isLoading.value = false;
                    showToast("Błąd wczytywania bazy stworzeń!");
                    return;
                }
                handleShopData(SHOP_LIST_DATA);
            } catch (err) {
                console.error("App init error:", err);
                isLoading.value = false;
            }
        });

        watch([selectedMutations, preferredBaseIndex, isKastratSelected], () => {
            if (selectedDinoName.value && !isApplyingUrl && !isLoading.value) updateUrl(false);
        }, { deep: true });

        watch(isLoading, (v) => { if (!v) updateUrl(false); });

        watch([
            filteredDinos,
            selectedDinoName,
            selectedCategory,
            sortBy,
            selectedSex,
            selectedAge,
            isKastratActive,
            bestMatchVariant,
            isLoading,
            () => toast.value.show
        ], () => {
            refreshIcons();
        });

        return {
            searchQuery, selectedCategory, sortBy, maxPriceFilter, maxAvailablePrice, isLoading, toast,
            filteredDinos, selectedDinoName, selectedDino, baseVariants, preferredBaseIndex, activeBase, baseLevel,
            readyPresets, isExactPresetActive, isKastratRequired, isKastratSelected, isKastratActive,
            selectedSex, selectedAge, toggleSex, toggleAge, kastratDiscount, fitLength, priceSliderTop,
            calculatedLevel, selectionMutationTotal, displayPrice, kastratPercent, mainStats, isMobileSummaryOpen, showPriceFilterModal,
            selectDino, goHome, ...tribeEntry, setStatMutation, toggleKastrat, applyPreset, resetConfig,
            getStatValue, availableMutations, splitVariant, formatPrice, translateType, translateDLC, getDinoImg, copyOrder, copyLink,
            onSearchInput, resetAllFilters, selectedMutations, bestMatchVariant,
            ...koszyk, addSelectedToCart
        };
    }
}).mount('#app');
