// Koszyk: panel z prawej, zapis w przeglądarce i wysyłka zamówienia do funkcji `zamowienie`.
// Ceny gotowych wariantów serwer i tak liczy od nowa z tabeli ofert.
// Wygląd zamówienia na Discordzie: ten sam dla „Kopiuj zamówienie” przy dino i w koszyku.
const ORDER_HEADER = '📦 **HALUSZKI SHOP — ZAMÓWIENIE**';
const ORDER_LINE = '━━━━━━━━━━━━━━━━━━━━━━━━━━━━';
function orderBlock(i) {
    const custom = i.custom ?? i.min !== i.sug;
    const price = custom
        ? `${formatPrice(i.min)} - ${formatPrice(i.sug)} DD (Wycena automatyczna)`
        : `${formatPrice(i.min)} DD`;
    const muts = MAIN_STATS.filter(s => i.mut[s.key]);
    const total = muts.reduce((sum, s) => sum + i.mut[s.key], 0);
    return [
        `🦖 **Stworzenie:** ${i.dino}`,
        i.ile > 1 && `🔢 **Ilość:** ${i.ile}`,
        `📊 **Poziom całkowity:** ${i.lvl} LVL (Baza: ${i.baza} LVL)`,
        `💰 **Cena:** ${price}${i.ile > 1 ? ' za sztukę' : ''}`,
        i.plec && `🧬 **Płeć:** ${i.plec === 'samiec' ? 'Samiec ♂' : 'Samica ♀'}`,
        i.wiek && `🐣 **Postać:** ${i.wiek === 'dorosly' ? 'Dorosły' : 'Do wyklucia na miejscu'}`,
        i.kastrat && `✂️ **Kastrat:** TAK${i.kastratWym === undefined ? '' : i.kastratWym ? ' (Wymagany)' : ' (-20% w cenie)'}`,
        muts.length && `\n🛠️ **Konfiguracja mutacji (+${total} pkt):**\n${muts.map(s => `• **${s.label}:** +${i.mut[s.key]} pkt`).join('\n')}`,
        `\n🚚 **Dostępność:** ${custom ? 'Wycena indywidualna / realizacja na zamówienie' : 'Gotowy wariant z katalogu (2-12h)'}`,
        i.url && `🔗 **Podgląd:** ${i.url}`
    ].filter(Boolean).join('\n');
}

function useKoszyk({ showToast, formatPrice }) {
    const { ref, computed, watch } = Vue;
    const KEY = 'haluszki-koszyk';
    const MAX = 10;
    const STAT_PL = { HP: 'zdrowie', STAM: 'stamina', WH: 'waga', DMG: 'obrażenia', OX: 'tlen', FOOD: 'jedzenie' };

    const load = () => {
        try {
            const saved = JSON.parse(localStorage.getItem(KEY));
            return Array.isArray(saved) ? saved.filter(i => i && i.dino && i.mut && i.ile > 0) : [];
        } catch (e) {
            return [];
        }
    };
    const cart = ref(load());
    const cartOpen = ref(false);
    const cartNick = ref('');
    const cartTrap = ref('');
    const cartSending = ref(false);
    const cartError = ref('');
    const cartDone = ref(null); // { numer, wyslano }

    watch(cart, v => {
        try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* tryb prywatny */ }
    }, { deep: true });
    window.addEventListener('keydown', e => { if (e.key === 'Escape') cartOpen.value = false; });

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

    const changed = () => { cartError.value = ''; cartDone.value = null; };

    const addToCart = item => {
        changed();
        if (cartCount.value >= MAX) {
            showToast(`W koszyku może być do ${MAX} sztuk`);
        } else {
            const id = JSON.stringify([item.dino, item.baza, item.mut, item.kastrat, item.plec, item.wiek]);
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
            `💰 **Suma: ${cartTotal.value}**`
        ].join('\n');
        navigator.clipboard.writeText(text)
            .then(() => showToast('Skopiowano zamówienie na Discord!'))
            .catch(() => showToast('Błąd kopiowania. Zezwól przeglądarce na dostęp do schowka.'));
    };

    const sendOrder = async () => {
        if (cartSending.value || !cart.value.length) return;
        changed();
        const nick = cartNick.value.trim();
        if (nick.length < 2) {
            cartError.value = 'Wpisz swój nick z Discorda.';
            return;
        }
        cartSending.value = true;
        try {
            const res = await fetch(`${SUPABASE_URL}/functions/v1/zamowienie`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nick,
                    www: cartTrap.value,
                    pozycje: cart.value.map(i => ({
                        dino: i.dino, baza: i.baza, mut: i.mut, kastrat: i.kastrat, plec: i.plec, wiek: i.wiek,
                        ile: i.ile, widzial: { min: i.min, sug: i.sug }
                    }))
                }),
                signal: AbortSignal.timeout(45000)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            cartDone.value = data;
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
        cart, cartOpen, cartNick, cartTrap, cartSending, cartError, cartDone, cartCount, cartTotal,
        priceRange, cartItemInfo, addToCart, changeQty, removeFromCart, copyCart, sendOrder
    };
}
