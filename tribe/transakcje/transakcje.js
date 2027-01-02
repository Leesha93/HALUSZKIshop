// Lista transakcji: zamówienia ze sklepiku (tabela `zamowienia`), także stare przeniesione z Discorda.
// Status zmienia funkcja bazy `ustaw_status`, ręczny wpis dodaje `dodaj_zamowienie_reczne`.
const el = id => document.getElementById(id);
const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const MUT_KEYS = ['HP', 'DMG', 'STAM', 'WH', 'OX', 'FOOD'];
const dateFmt = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', year: 'numeric' });
const monthFmt = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', month: 'long', year: 'numeric' });

// Anulowane i przygotowane są zapisane przy pierwszej pozycji, status w bazie zostaje 'nowe'
const stateOf = order => order.status === 'zrealizowane' ? 'zrealizowane'
    : order.pozycje[0]?.anulowal ? 'anulowane'
    : order.pozycje[0]?.przygotowal ? 'przygotowane' : 'nowe';

function prepare(order) {
    const state = stateOf(order);
    const first = order.pozycje[0] || {};
    const who = { nowe: first.reczne, zrealizowane: order.zrealizowal, anulowane: first.anulowal, przygotowane: first.przygotowal }[state];
    const items = order.pozycje.map(p => {
        const muts = MUT_KEYS.filter(k => p.mut?.[k]).map(k => `${k} +${p.mut[k]}`);
        const details = [p.lvl && `${p.lvl} LVL`, ...muts, p.kastrat && 'kastrat'].filter(Boolean).join(', ');
        return { name: (p.ile > 1 ? `${p.ile}× ` : '') + p.dino, details };
    });
    // Stare wpisy z Discorda mają oryginalny tekst; pokazujemy go raz na zamówienie
    const original = [...new Set(order.pozycje.map(p => p.opis).filter(Boolean))]
        .filter(text => !order.pozycje.some(p => p.dino === text));
    const date = new Date(order.utworzono);
    const amount = order.suma_min === order.suma_max ? fmt(order.suma_min) : `${fmt(order.suma_min)}–${fmt(order.suma_max)}`;
    return {
        ...order, state, who, items, original, amount, date, month: monthFmt.format(date),
        text: [order.id, order.nick, ...order.pozycje.flatMap(p => [p.dino, p.opis])].join(' ').toLowerCase()
    };
}

const node = (tag, className, ...children) => {
    const n = document.createElement(tag);
    n.className = className;
    n.append(...children);
    return n;
};
const note = text => node('span', 'note', text);

function row(o) {
    const dino = node('td', 'dino', ...o.items.map(i => node('div', '', i.name, ...(i.details ? [note(i.details)] : []))),
        ...o.original.map(text => note(`Wpis: ${text}`)));
    return node('tr', '',
        node('td', 'nowrap num', `#${o.id}`),
        node('td', 'nowrap num', dateFmt.format(o.date)),
        node('td', 'nick', o.nick),
        dino,
        node('td', 'right nowrap num amount', o.amount),
        node('td', 'state', statusSelect(o), ...(o.who ? [note(o.who)] : [])));
}

const STATES = ['nowe', 'przygotowane', 'zrealizowane', 'anulowane'];

function statusSelect(o) {
    const select = node('select', `tag ${o.state}`, ...STATES.map(s => new Option(s, s)));
    select.value = o.state;
    select.disabled = document.documentElement.classList.contains('guest');
    select.setAttribute('aria-label', `Status zamówienia nr ${o.id}`);
    select.addEventListener('change', async () => {
        select.disabled = true;
        el('error').textContent = '';
        try {
            await must(db.rpc('ustaw_status', { p_id: o.id, p_status: select.value }));
            await reload();
        } catch (err) {
            console.error(err);
            el('error').textContent = `Nie udało się zmienić statusu zamówienia nr ${o.id}. Odśwież stronę i spróbuj jeszcze raz.`;
            select.value = o.state;
            select.disabled = false;
        }
    });
    return select;
}

let orders = [];

function render() {
    const words = el('search').value.trim().toLowerCase();
    const status = el('status').value, month = el('month').value;
    const shown = orders.filter(o => (!words || o.text.includes(words)) && (!status || o.state === status) && (!month || o.month === month));
    const done = shown.filter(o => o.state === 'zrealizowane');
    const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const sum = list => fmt(list.reduce((total, o) => total + o.suma_min, 0));
    const recent = done.filter(o => o.date >= since);
    el('summary').textContent = `Transakcji: ${shown.length} z ${orders.length}. Zrealizowanych: ${done.length}, razem ${sum(done)} DD. Z ostatnich 30 dni: ${recent.length}, razem ${sum(recent)} DD.`;
    el('rows').replaceChildren(...shown.map(row));
    if (!shown.length) {
        const td = node('td', 'empty', orders.length ? 'Nic nie pasuje do wyszukiwania i filtrów.' : 'Nie ma jeszcze żadnych transakcji.');
        td.colSpan = 6;
        el('rows').append(node('tr', '', td));
    }
}

async function reload() {
    const rows = await loadAll('zamowienia', 'id,nick,pozycje,suma_min,suma_max,status,utworzono,zrealizowal');
    orders = rows.map(prepare).sort((a, b) => b.date - a.date || b.id - a.id);
    const month = el('month').value;
    const months = [...new Set(orders.map(o => o.month))];
    el('month').replaceChildren(new Option('Każdy miesiąc', ''), ...months.map(m => new Option(m, m)));
    el('month').value = months.includes(month) ? month : '';
    el('nicks').replaceChildren(...[...new Set(orders.map(o => o.nick))].sort((a, b) => a.localeCompare(b, 'pl')).map(n => new Option(n)));
    render();
}

// --- Ręczne dodawanie zamówienia ---
let offers = new Map(); // podpis na liście podpowiedzi -> oferta

const offerLabel = o => {
    const muts = MUT_KEYS.filter(k => o[`mut_${k.toLowerCase()}`]).map(k => `${k} +${o[`mut_${k.toLowerCase()}`]}`);
    return [o.dinek.trim(), o.lvl && `${o.lvl} LVL`, ...muts, o.kastrat && 'kastrat', `${o.cena} DD`].filter(Boolean).join(' · ');
};

async function loadOffers() {
    const rows = await loadAll('oferty', 'id,dinek,cena,lvl,kastrat,mut_hp,mut_dmg,mut_stam,mut_wh,mut_ox,mut_food');
    rows.sort((a, b) => a.dinek.localeCompare(b.dinek, 'pl') || a.cena - b.cena);
    offers = new Map(rows.map(o => [offerLabel(o), o]));
    el('offers').replaceChildren(...[...offers.keys()].map(label => new Option(label)));
}

const field = (className, text, attributes) => {
    const input = node('input', '');
    Object.entries(attributes).forEach(([k, v]) => input.setAttribute(k, v));
    return node('label', className, text, input);
};

const itemRows = () => [...el('items').children].map(item => {
    const [dino, qty, price] = item.querySelectorAll('input');
    return { item, dino, qty, price };
});

function total() {
    const sum = itemRows().reduce((s, r) => s + (Number(r.qty.value) || 0) * (Number(r.price.value) || 0), 0);
    el('total').textContent = `Razem: ${fmt(sum)} DD`;
}

function addItem() {
    const remove = node('button', 'btn btn-secondary remove', 'Usuń');
    remove.type = 'button';
    const item = node('div', 'item',
        field('grow', 'Dino (z ofert albo wpisz)', { list: 'offers', required: '', maxlength: 200, autocomplete: 'off' }),
        field('qty', 'Ilość', { type: 'number', min: 1, max: 100, step: 1, value: 1, required: '', inputmode: 'numeric' }),
        field('price', 'Cena za szt.', { type: 'number', min: 0, max: 10000000, step: 1, required: '', inputmode: 'numeric' }),
        remove);
    const [dino, , price] = item.querySelectorAll('input');
    dino.addEventListener('input', () => {
        const offer = offers.get(dino.value);
        if (offer) price.value = offer.cena;
        total();
    });
    item.addEventListener('input', total);
    remove.addEventListener('click', () => {
        item.remove();
        syncItems();
    });
    el('items').append(item);
    syncItems();
}

// Ostatniej pozycji nie da się usunąć, a dwudziesta pierwsza się nie zmieści
function syncItems() {
    const rows = itemRows();
    rows.forEach(r => { r.item.querySelector('.remove').hidden = rows.length === 1; });
    el('add-item').disabled = rows.length >= 20;
    total();
}

const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date());

function openForm() {
    el('form').reset();
    el('form-error').textContent = '';
    el('f-date').max = el('f-date').value = today();
    el('items').replaceChildren();
    addItem();
    el('dialog').showModal();
}

async function save(event) {
    event.preventDefault();
    el('form-error').textContent = '';
    el('save').disabled = true;
    const items = itemRows().map(r => {
        const offer = offers.get(r.dino.value);
        return {
            dino: offer ? offer.dinek.trim() : r.dino.value.trim(),
            oferta_id: offer?.id ?? null,
            ile: Number(r.qty.value),
            cena: Number(r.price.value)
        };
    });
    try {
        const { error } = await db.rpc('dodaj_zamowienie_reczne', {
            p_nick: el('f-nick').value, p_pozycje: items, p_data: el('f-date').value, p_status: el('f-status').value
        });
        if (error) throw error;
        el('dialog').close();
        // Filtry czyścimy, żeby nowy wpis było widać
        ['search', 'status', 'month'].forEach(id => { el(id).value = ''; });
        await reload();
    } catch (err) {
        console.error(err);
        // P0001 to nasze własne komunikaty z funkcji bazy
        el('form-error').textContent = err.code === 'P0001' ? err.message : 'Nie udało się zapisać. Spróbuj jeszcze raz.';
    }
    el('save').disabled = false;
}

async function boot() {
    await requireMember();
    await reload();
    ['search', 'status', 'month'].forEach(id => el(id).addEventListener('input', render));
    el('add').addEventListener('click', openForm);
    el('add-item').addEventListener('click', addItem);
    el('cancel').addEventListener('click', () => el('dialog').close());
    el('form').addEventListener('submit', save);
    el('boot').remove();
    el('app').hidden = false;
    // Bez ofert formularz nadal działa, tylko bez podpowiedzi
    await loadOffers().catch(console.error);
}

boot().catch(showBootError);
