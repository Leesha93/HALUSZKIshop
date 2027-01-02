// Koszyk i „Moje zamówienia”: panele z prawej, zapis w przeglądarce i wysyłka zamówienia do funkcji `zamowienie`.
// Ceny gotowych wariantów serwer i tak liczy od nowa z tabeli ofert.
// Wygląd zamówienia na Discordzie: ten sam dla „Kopiuj zamówienie” przy dino i w koszyku.
const ORDER_HEADER = '📦 **HALUSZKI SHOP — ZAMÓWIENIE**';
const ORDER_LINE = '━━━━━━━━━━━━━━━━━━━━━━━━━━━━';
// Czas realizacji, pokazywany przed wysłaniem zamówienia i po nim
// Profile na Discordzie osób wydających zamówienia
const PICKUP_PEOPLE = [
    { nazwa: 'Leesha', id: '424334279770636300' },
    { nazwa: 'Hazu', id: '356876765756391425' },
    { nazwa: 'HaMiku (Kacpeu)', id: '568480052790951937' }
];
const isCustomItem = i => i.custom ?? i.min !== i.sug;
const pickupTime = custom => custom ? '2–48 h' : '2–24 h';
// Wariant spoza listy ma jedną cenę: minimalna z kalkulatora +5%, do pełnych 100 DD, dopłata najwyżej 500 DD.
const customPrice = min => Math.min(min + 500, Math.round(min * 105 / 10000) * 100);

function orderBlock(i) {
    const custom = isCustomItem(i);
    const price = `${formatPrice(i.min)} DD`;
    const muts = MAIN_STATS.filter(s => i.mut[s.key]);
    const total = muts.reduce((sum, s) => sum + i.mut[s.key], 0);
    return [
        `🦖 **Stworzenie:** ${i.dino}`,
        i.ile > 1 && `🔢 **Ilość:** ${i.ile}`,
        `📊 **Poziom całkowity:** ${i.lvl} LVL (Baza: ${i.baza} LVL)`,
        `💰 **Cena:** ${price}${i.ile > 1 ? ' za sztukę' : ''}`,
        i.plec && `🧬 **Płeć:** ${i.plec === 'samiec' ? 'Samiec ♂' : 'Samica ♀'}`,
        i.wiek && `🐣 **Postać:** ${i.wiek === 'dorosly' ? 'Dorosły' : 'Do wyklucia na miejscu'}`,
        i.kastrat && `✂️ **Kastrat:** TAK${i.kastratWym === undefined ? '' : i.kastratWym ? ' (Wymagany)' : i.custom && i.dino.startsWith('GIGADESMODUS') ? ' (z rabatem)' : ' (-20% w cenie)'}`,
        muts.length && `\n🛠️ **Konfiguracja mutacji (+${total} pkt):**\n${muts.map(s => `• **${s.label}:** +${i.mut[s.key]} pkt`).join('\n')}`,
        `\n🚚 **Dostępność:** ${custom ? 'Realizacja na zamówienie (2–48 h)' : 'Gotowy wariant z katalogu (2–24 h)'}`,
        i.url && `🔗 **Podgląd:** ${i.url}`
    ].filter(Boolean).join('\n');
}

// Linijka dla tribu na końcu skopiowanego zamówienia. Bot odczytuje z niej pozycje
// („Dodaj zamówienie” pod wiadomością albo /z); ceny i tak liczy od nowa serwer.
function orderCode(items) {
    const flags = i => [i.kastrat && 'k', i.plec === 'samiec' && 's', i.plec === 'samica' && 'f',
        i.wiek === 'dorosly' && 'd', i.wiek === 'wyklucie' && 'w'].filter(Boolean).join('');
    const line = items.map(i => [i.dino, i.ile || 1, i.baza, MAIN_STATS.map(s => i.mut[s.key] || 0).join('.'), flags(i), i.min, i.sug].join('~')).join(';');
    return `🔑 Kod dla tribu: \`HZ1:${line}\``;
}

function useKoszyk({ showToast, formatPrice }) {
    const { ref, computed, watch } = Vue;
    const KEY = 'haluszki-koszyk';
    const MAX = 10;
    const STAT_PL = { HP: 'zdrowie', STAM: 'stamina', WH: 'waga', DMG: 'obrażenia', OX: 'tlen', FOOD: 'jedzenie' };

    const load = () => {
        try {
            const saved = JSON.parse(localStorage.getItem(KEY));
            if (!Array.isArray(saved)) return [];
            // Pozycje zapisane jeszcze z widełkami dostają jedną cenę
            return saved.filter(i => i && i.dino && i.mut && i.ile > 0)
                .map(i => i.min === i.sug ? i : { ...i, min: customPrice(i.min), sug: customPrice(i.min) });
        } catch (e) {
            return [];
        }
    };
    const cart = ref(load());
    const cartOpen = ref(false);
    // Szerokość obu paneli na komputerze: przeciągana za lewą krawędź i zapamiętywana
    const PANEL = 'haluszki-panel';
    const clampPanel = w => Math.round(Math.max(420, Math.min(w, window.innerWidth - 80)));
    const panelWidth = ref(560);
    try { panelWidth.value = Number(localStorage.getItem(PANEL)) || 560; } catch (e) { /* tryb prywatny */ }
    const setPanel = w => {
        panelWidth.value = clampPanel(w);
        try { localStorage.setItem(PANEL, panelWidth.value); } catch (e) { /* tryb prywatny */ }
    };
    let dragging = false;
    const gripDown = e => { dragging = true; e.target.setPointerCapture?.(e.pointerId); e.preventDefault(); };
    const gripMove = e => { if (dragging) setPanel(document.documentElement.clientWidth - e.clientX); };
    const gripUp = () => { dragging = false; };
    const cartNick = ref('');
    const cartTrap = ref('');
    const cartConfirm = ref(false);
    const nickInput = ref(null);
    const nickError = ref('');
    watch(cartNick, () => { nickError.value = ''; });
    // Te same zasady co w funkcji `zamowienie`, żeby błąd wyszedł przed potwierdzeniem
    const checkNick = nick => {
        if (!nick) return 'Bez nicku nie wyślemy zamówienia. Wpisz swój nick z Discorda.';
        if (nick.length < 2 || nick.length > 32 || /[`@<>]|:\/\/|discord\.gg/i.test(nick)) {
            return 'Wpisz nick z Discorda (2–32 znaki, bez @ i linków).';
        }
        return '';
    };
    const cartSending = ref(false);
    const cartError = ref('');
    const cartDone = ref(null); // { numer, wyslano }

    watch(cart, v => {
        try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* tryb prywatny */ }
    }, { deep: true });
    const mine = useMojeZamowienia({ showToast });
    window.addEventListener('keydown', e => { if (e.key !== 'Escape') return;
        if (cartDone.value) cartDone.value = null;
        else cartOpen.value = mine.mineOpen.value = false; });
    const showStatus = () => { cartOpen.value = false; mine.openMine(); };

    const cartCount = computed(() => cart.value.reduce((s, i) => s + i.ile, 0));
    const priceRange = (min, sug) => min === sug ? `${formatPrice(min)} DD` : `${formatPrice(min)} - ${formatPrice(sug)} DD`;
    const cartTotal = computed(() => priceRange(
        cart.value.reduce((s, i) => s + i.min * i.ile, 0),
        cart.value.reduce((s, i) => s + i.sug * i.ile, 0)
    ));
    const cartItemInfo = item => [
        `${item.lvl} LVL`,
        Object.keys(STAT_PL).filter(s => item.mut[s]).map(s => `${STAT_PL[s]} +${item.mut[s]}`).join(', ') || 'bez mutacji',
        item.plec && (item.plec === 'samiec' ? 'samiec' : 'samica'),
        item.wiek && (item.wiek === 'dorosly' ? 'dorosły' : 'do wyklucia'),
        item.kastrat && 'kastrat'
    ].filter(Boolean).join(' · ');

    const changed = () => { cartError.value = ''; cartDone.value = null; cartConfirm.value = false; };
    // Zamknięcie panelu cofa potwierdzenie: po powrocie klient zaczyna od koszyka
    watch(cartOpen, open => { if (!open) cartConfirm.value = false; });
    const cartCustom = computed(() => cart.value.some(isCustomItem));

    const addToCart = item => {
        changed();
        if (cartCount.value >= MAX) {
            showToast(`W koszyku może być do ${MAX} sztuk`);
        } else {
            const id = JSON.stringify([item.dino, item.typ, item.baza, item.mut, item.kastrat, item.plec, item.wiek]);
            const same = cart.value.find(i => i.id === id);
            // Ta sama konfiguracja: kolejna sztuka, z aktualną ceną
            if (same) Object.assign(same, item, { ile: same.ile + 1 });
            else cart.value.push({ ...item, id, ile: 1 });
        }
        cartOpen.value = true;
    };
    const changeQty = (item, step) => {
        changed();
        if (step > 0 && cartCount.value >= MAX) return showToast(`W koszyku może być do ${MAX} sztuk`);
        item.ile = Math.max(1, item.ile + step);
    };
    const removeFromCart = item => {
        changed();
        cart.value = cart.value.filter(i => i !== item);
    };

    const copyCart = () => {
        const nick = cartNick.value.trim();
        const text = [
            ORDER_HEADER + (nick ? `\nNick: ${nick}` : ''),
            ORDER_LINE,
            cart.value.map(orderBlock).join(`\n${ORDER_LINE}\n`),
            ORDER_LINE,
            `💰 **Suma: ${cartTotal.value}**`,
            orderCode(cart.value)
        ].join('\n');
        navigator.clipboard.writeText(text)
            .then(() => showToast('Skopiowano zamówienie na Discord!'))
            .catch(() => showToast('Błąd kopiowania. Zezwól przeglądarce na dostęp do schowka.'));
    };

    // „Zamów” tylko otwiera potwierdzenie; wysyła dopiero „Potwierdzam zamówienie”
    const askConfirm = () => {
        if (cartSending.value || !cart.value.length) return;
        changed();
        nickError.value = checkNick(cartNick.value.trim());
        if (nickError.value) {
            nickInput.value?.focus();
            return;
        }
        cartConfirm.value = true;
    };

    const sendOrder = async () => {
        if (cartSending.value || !cart.value.length || !cartConfirm.value) return;
        cartError.value = '';
        const nick = cartNick.value.trim();
        cartSending.value = true;
        try {
            const res = await fetch(`${SUPABASE_URL}/functions/v1/zamowienie`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nick,
                    www: cartTrap.value,
                    kod: mine.orderCode(),
                    pozycje: cart.value.map(i => ({
                        dino: i.dino, typ: i.typ, baza: i.baza, mut: i.mut, kastrat: i.kastrat, plec: i.plec, wiek: i.wiek,
                        ile: i.ile, widzial: { min: i.min, sug: i.sug }
                    }))
                }),
                signal: AbortSignal.timeout(45000)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            cartDone.value = { ...data, custom: cartCustom.value };
            cartConfirm.value = false;
            // Gdy bot nie dostarczył wiadomości, koszyk zostaje do skopiowania
            if (data.wyslano) cart.value = [];
        } catch (err) {
            cartError.value = err.name === 'Error' && err.message
                ? err.message
                : 'Nie udało się wysłać zamówienia. Skopiuj je i wyślij na Discordzie.';
        } finally {
            cartSending.value = false;
        }
    };

    return {
        PICKUP_PEOPLE, isCustomItem, pickupTime, cartConfirm, cartCustom, askConfirm, nickInput, nickError,
        cart, cartOpen, panelWidth, setPanel, gripDown, gripMove, gripUp, cartNick, cartTrap, cartSending, cartError, cartDone, cartCount, cartTotal,
        priceRange, cartItemInfo, addToCart, changeQty, removeFromCart, copyCart, sendOrder,
        ...mine, showStatus
    };
}

// „Moje zamówienia”: dostęp daje tylko losowy kod zapisany w przeglądarce (nick niczego nie otwiera).
// Kody: pierwszy idzie z nowymi zamówieniami, pozostałe tylko do podglądu (po wklejeniu kodu z innego urządzenia).
function useMojeZamowienia({ showToast }) {
    const { ref, computed } = Vue;
    const KEY = 'haluszki-kody';
    const STATUSY = {
        wyslane: { nazwa: 'Wysłane', klasa: 'border-sky-300 text-sky-300', krok: 1 },
        przygotowane: { nazwa: 'Przygotowane', klasa: 'border-amber-400 text-amber-400', krok: 2 },
        zrealizowane: { nazwa: 'Zrealizowane', klasa: 'border-emerald-400 text-emerald-400', krok: 0 },
        anulowane: { nazwa: 'Anulowane', klasa: 'border-rose-400 text-rose-400', krok: 0 }
    };
    const isCode = c => typeof c === 'string' && /^[0-9a-f]{32}$/.test(c);
    const load = () => {
        try {
            const saved = JSON.parse(localStorage.getItem(KEY));
            return Array.isArray(saved) ? saved.filter(isCode).slice(0, 5) : [];
        } catch (e) {
            return [];
        }
    };
    const codes = ref(load());
    const save = list => {
        codes.value = list.slice(0, 5);
        try { localStorage.setItem(KEY, JSON.stringify(codes.value)); } catch (e) { /* tryb prywatny */ }
    };
    const mineOpen = ref(false);
    const mineOrders = ref([]);
    const mineLoading = ref(false);
    const mineError = ref('');
    const cancelAsk = ref('');   // data zamówienia, przy którym pytamy „na pewno?”
    const cancelBusy = ref(false);
    const cancelError = ref(null); // { kiedy, tekst }
    const codeShown = ref(false);
    const codeInput = ref('');
    const codeError = ref('');
    const myCode = computed(() => codes.value[0] || '');

    const orderCode = () => {
        // Druga karta mogła już utworzyć kod
        const stored = load();
        if (stored.length) codes.value = stored;
        if (!codes.value.length) {
            save([Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')]);
        }
        return codes.value[0];
    };

    let request = 0;
    const loadMine = async () => {
        const mineRequest = ++request;
        mineError.value = '';
        if (!codes.value.length) {
            mineOrders.value = [];
            mineLoading.value = false;
            return;
        }
        mineLoading.value = true;
        try {
            const res = await fetch(`${SUPABASE_URL}/functions/v1/moje-zamowienia`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kody: codes.value }),
                signal: AbortSignal.timeout(15000)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            if (mineRequest === request) mineOrders.value = data.zamowienia;
        } catch (e) {
            if (mineRequest === request) mineError.value = 'Nie udało się pobrać zamówień. Spróbuj za chwilę.';
        }
        if (mineRequest === request) mineLoading.value = false;
    };
    const openMine = () => {
        const stored = load();
        if (stored.length) codes.value = stored;
        codeShown.value = false;
        codeError.value = '';
        cancelAsk.value = '';
        cancelError.value = null;
        mineOpen.value = true;
        loadMine();
    };
    const askCancel = order => { cancelAsk.value = order.kiedy; cancelError.value = null; };
    const cancelOrder = async order => {
        if (cancelBusy.value) return;
        cancelBusy.value = true;
        cancelError.value = null;
        try {
            const res = await fetch(`${SUPABASE_URL}/functions/v1/moje-zamowienia`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kody: codes.value, anuluj: order.kiedy }),
                signal: AbortSignal.timeout(15000)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            order.status = 'anulowane';
            showToast('Zamówienie anulowane');
        } catch (e) {
            cancelError.value = {
                kiedy: order.kiedy,
                tekst: e.name === 'Error' && e.message ? e.message : 'Nie udało się anulować. Spróbuj za chwilę.'
            };
        }
        cancelAsk.value = '';
        cancelBusy.value = false;
        loadMine();
    };
    const copyCode = () => {
        navigator.clipboard.writeText(myCode.value)
            .then(() => showToast('Skopiowano kod'))
            .catch(() => { codeShown.value = true; showToast('Zaznacz kod i skopiuj ręcznie'); });
    };
    const useCode = () => {
        const code = codeInput.value.replace(/\s+/g, '').toLowerCase();
        if (!isCode(code)) {
            codeError.value = 'To nie wygląda na kod. Skopiuj go w całości.';
            return;
        }
        codeError.value = '';
        codeInput.value = '';
        save([code, ...codes.value.filter(c => c !== code)]);
        loadMine();
    };
    const orderDate = iso => new Date(iso).toLocaleString('pl-PL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

    return {
        STATUSY, mineOpen, mineOrders, mineLoading, mineError, myCode, codeShown, codeInput, codeError,
        cancelAsk, cancelBusy, cancelError, askCancel, cancelOrder,
        orderCode, openMine, loadMine, copyCode, useCode, orderDate
    };
}
