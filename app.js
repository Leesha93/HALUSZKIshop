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
    { key: 'FOOD', label: 'Jedzenie', img: '30px-Food.webp', filter: 'brightness(0) saturate(100%) invert(35%) saturate(464%) hue-rotate(93deg) brightness(92%) contrast(89%)', mutKey: 'mut FOOD' }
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
    if (p === null || p === undefined || isNaN(p)) return "0";
    return p.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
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
        'AST': 'Astraeos'
    };
    return dlcMap[dlc] || dlc;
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
            rawData.value.forEach(item => {
                const name = item.DINEK;
                if (!name) return;
                
                if (!groups[name]) {
                    groups[name] = {
                        name: name,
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
                groups[name].variants.push(item);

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
                    groups[name].isNew = true;
                }

                if (item['SIODLO MAX'] === 'X' || item['SIODLO MAX'] === 'x') {
                    groups[name].hasSaddle = true;
                }

                const mutSum = mainStats.reduce((sum, s) => sum + (parseInt(item[s.mutKey]) || 0), 0);
                const baseLvl = (parseInt(item.LVL) || 0) - mutSum;

                if (mutSum > 0) groups[name].hasMutations = true;

                const c = item.CENA ? parseInt(item.CENA.replace(/\s/g, '')) : 0;
                if (!isNaN(c) && c > 0) {
                    // Tylko warianty bazowe (bez mutacji) definiują zakres cen bazowych stworzenia
                    if (mutSum === 0) {
                        if (c < groups[name].minBasePrice) groups[name].minBasePrice = c;
                        if (c > groups[name].maxBasePrice) groups[name].maxBasePrice = c;
                    } else if (groups[name].minBasePrice === Infinity) {
                        groups[name].minBasePrice = c;
                        groups[name].maxBasePrice = c;
                    }
                }

                if (mutSum === 0) {
                    if (baseLvl >= groups[name].maxBaseLevel) {
                        groups[name].maxBaseLevel = baseLvl;
                        const stats = {};
                        mainStats.forEach(s => stats[s.key] = parseInt(item[s.key]) || 0);
                        groups[name].representativeStats = stats;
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

        // --- Filtrowanie i sortowanie katalogu ---
        const filteredDinos = computed(() => {
            let list = [...processedData.value];

            // 1. Wyszukiwarka
            if (searchQuery.value.trim()) {
                const q = searchQuery.value.trim().toLowerCase();
                list = list.filter(d => 
                    d.name.toLowerCase().includes(q) || 
                    translateType(d.typ).toLowerCase().includes(q) ||
                    (d.dlc && d.dlc.toLowerCase().includes(q))
                );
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
            if (maxPriceFilter.value < maxAvailablePrice.value) {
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
            return processedData.value.find(d => d.name === selectedDinoName.value) || null;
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

                return {
                    variantIndex: idx,
                    raw: v,
                    lvl: v.LVL,
                    mutSum,
                    isPureBase,
                    label,
                    activeMutsDesc: activeMuts.length > 0 ? activeMuts.join(', ') : 'Baza wyjściowa bez mutacji',
                    price: v.CENA || '0',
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
            const fullName = selectedDinoName.value.toUpperCase();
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
                        const foundVar = Object.keys(entry.variants).find(v => {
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
                
                // Jeśli kastrat zaznaczony ręcznie i wariant pierwotnie nie był kastratem
                if (isKastratSelected.value && !match.KASTRAT) {
                    finalVal = Math.ceil((minVal * 0.8) / 100) * 100;
                } else {
                    finalVal = minVal;
                }
                isCustom = false;
            } else {
                const calc = calculatedPrice.value;
                minVal = (isKastratSelected.value && !isKastratRequired.value) ? Math.ceil((calc.min * 0.8) / 100) * 100 : calc.min;
                sugVal = (isKastratSelected.value && !isKastratRequired.value) ? Math.ceil((calc.sug * 0.8) / 100) * 100 : calc.sug;
                finalVal = minVal;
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
                const calc = calculatedPrice.value;
                return calc.min - Math.ceil((calc.min * 0.8) / 100) * 100;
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
            isKastratSelected.value = String(raw.KASTRAT || '').toUpperCase() === 'KASTRAT';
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

        // --- Nawigacja i URL ---
        const selectDino = (name) => {
            selectedDinoName.value = name;
            preferredBaseIndex.value = 0;
            selectedMutations.value = {};
            isKastratSelected.value = false;
            selectedSex.value = null;
            selectedAge.value = null;
            window.scrollTo({ top: 0, behavior: 'smooth' });
            updateUrl();
        };

        const goHome = () => {
            selectedDinoName.value = "";
            preferredBaseIndex.value = 0;
            selectedMutations.value = {};
            isKastratSelected.value = false;
            selectedSex.value = null;
            selectedAge.value = null;
            updateUrl();
        };

        const updateUrl = () => {
            try {
                if (!selectedDinoName.value) {
                    if (window.location.protocol !== 'file:') {
                        history.replaceState(null, '', window.location.pathname);
                    } else if (window.location.hash) {
                        history.replaceState(null, '', ' ');
                    }
                    document.title = 'HALUSZKIshop — Sklepik Stworzeń ARK | Mroczne Zakamarki';
                    return;
                }
                const slug = selectedDinoName.value.toLowerCase().replace(/[\s_]+/g, '-');
                history.replaceState(null, '', `#${slug}`);
                document.title = `${selectedDinoName.value} | HALUSZKIshop`;
            } catch (e) {
                // Obsługa specyficznych ograniczeń bezpieczeństwa protokołu file:///
                try {
                    if (selectedDinoName.value) {
                        window.location.hash = selectedDinoName.value.toLowerCase().replace(/[\s_]+/g, '-');
                    } else {
                        window.location.hash = '';
                    }
                } catch (hashErr) {}
            }
        };

        const checkUrlHash = () => {
            const hash = window.location.hash.replace(/^#\/?/, '').trim();
            if (!hash) return;
            const target = processedData.value.find(d => 
                d.name.toLowerCase() === hash.toLowerCase() ||
                d.name.toLowerCase().replace(/[\s_]+/g, '-') === hash.toLowerCase()
            );
            if (target) {
                selectedDinoName.value = target.name;
            }
        };

        // --- Eksport zamówienia do Discorda ---
        const copyOrder = () => {
            if (!selectedDino.value) return;

            const isCustom = displayPrice.value.isCustom;
            const priceStr = isCustom 
                ? `${formatPrice(displayPrice.value.min)} - ${formatPrice(displayPrice.value.sug)} DD (Wycena automatyczna)` 
                : `${formatPrice(displayPrice.value.final)} DD`;

            const activeMuts = mainStats.filter(s => selectedMutations.value[s.mutKey]);
            let mutsText = '';
            if (activeMuts.length > 0) {
                const list = activeMuts.map(s => `• **${s.label}:** +${selectedMutations.value[s.mutKey]} pkt`).join('\n');
                mutsText = `\n🛠️ **Konfiguracja mutacji (+${selectionMutationTotal.value} pkt):**\n${list}\n`;
            }

            let extras = '';
            if (selectedSex.value) {
                extras += `🧬 **Płeć:** ${selectedSex.value === 'samiec' ? 'Samiec ♂' : 'Samica ♀'}\n`;
            }
            if (selectedAge.value) {
                extras += `🐣 **Postać:** ${selectedAge.value === 'dorosly' ? 'Dorosły' : 'Do wyklucia na miejscu'}\n`;
            }
            if (isKastratActive.value) {
                extras += `✂️ **Kastrat:** TAK${!isKastratRequired.value ? ' (-20% w cenie)' : ' (Wymagany)'}\n`;
            }

            const availabilityText = isCustom ? 'Wycena indywidualna / realizacja na zamówienie' : 'Gotowy wariant z katalogu (2-12h)';

            const text = 
`📦 **HALUSZKI SHOP — ZAMÓWIENIE**
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🦖 **Stworzenie:** ${selectedDinoName.value}
📊 **Poziom całkowity:** ${calculatedLevel.value} LVL (Baza: ${baseLevel.value} LVL)
💰 **Cena:** ${priceStr}
${extras}${mutsText}
🚚 **Dostępność:** ${availabilityText}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;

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
            setTimeout(() => { toast.value.show = false; }, 3200);
        };

        const handleCsvResults = (results) => {
            rawData.value = results.data
                .filter(row => row.DINEK && row.DINEK.trim() !== "")
                .map(row => {
                    const clean = {};
                    Object.keys(row).forEach(k => clean[k.trim()] = (row[k] || "").trim());
                    return clean;
                });

            maxPriceFilter.value = maxAvailablePrice.value;
            checkUrlHash();
            window.addEventListener('hashchange', checkUrlHash);

            nextTick(() => {
                if (typeof lucide !== 'undefined') lucide.createIcons();
            });

            setTimeout(() => {
                isLoading.value = false;
            }, 400);
        };

        // --- Inicjalizacja cyklu życia ---
        onMounted(() => {
            try {
                iconList.value = typeof ICON_MAPPING !== 'undefined' ? Object.values(ICON_MAPPING) : [];

                // Próba wczytania przez HTTP/fetch (dla serwera / GitHub Pages)
                Papa.parse('shop_list.csv', {
                    download: true,
                    header: true,
                    skipEmptyLines: true,
                    delimiter: ";",
                    complete: handleCsvResults,
                    error: (err) => {
                        // Jeśli wczytywanie pliku lokalnie (file:///) zostało zablokowane przez politykę CORS przeglądarki,
                        // używamy natychmiast wbudowanego fallbacku danych shop_list_data.js
                        if (typeof EMBEDDED_SHOP_LIST_CSV !== 'undefined' && EMBEDDED_SHOP_LIST_CSV) {
                            console.info("Wczytano bazę stworzeń z lokalnego pliku danych (file:/// fallback)");
                            Papa.parse(EMBEDDED_SHOP_LIST_CSV, {
                                header: true,
                                skipEmptyLines: true,
                                delimiter: ";",
                                complete: handleCsvResults,
                                error: (fallbackErr) => {
                                    console.error("Błąd fallbacku CSV:", fallbackErr);
                                    isLoading.value = false;
                                    showToast("Błąd wczytywania bazy stworzeń!");
                                }
                            });
                        } else {
                            console.error("Błąd CSV:", err);
                            isLoading.value = false;
                            showToast("Błąd wczytywania bazy stworzeń!");
                        }
                    }
                });
            } catch (err) {
                console.error("App init error:", err);
                isLoading.value = false;
            }
        });

        watch([selectedDinoName, selectedCategory, sortBy, isMobileSummaryOpen], () => {
            nextTick(() => {
                if (typeof lucide !== 'undefined') lucide.createIcons();
            });
        });

        return {
            searchQuery, selectedCategory, sortBy, maxPriceFilter, maxAvailablePrice, isLoading, toast,
            filteredDinos, selectedDinoName, selectedDino, baseVariants, preferredBaseIndex, activeBase, baseLevel,
            readyPresets, isExactPresetActive, isKastratRequired, isKastratSelected, isKastratActive,
            selectedSex, selectedAge, toggleSex, toggleAge, kastratDiscount,
            calculatedLevel, selectionMutationTotal, displayPrice, mainStats, isMobileSummaryOpen, showPriceFilterModal,
            selectDino, goHome, setStatMutation, toggleKastrat, applyPreset, resetConfig,
            getStatValue, availableMutations, formatPrice, translateType, translateDLC, getDinoImg, copyOrder, copyLink,
            onSearchInput, resetAllFilters, selectedMutations, bestMatchVariant
        };
    }
}).mount('#app');
