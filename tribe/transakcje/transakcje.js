// Lista transakcji: zamówienia ze sklepiku (tabela `zamowienia`), także stare przeniesione z Discorda. Tylko odczyt.
const el = id => document.getElementById(id);
const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const MUT_KEYS = ['HP', 'DMG', 'STAM', 'WH', 'OX', 'FOOD'];
const dateFmt = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', year: 'numeric' });
const monthFmt = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', month: 'long', year: 'numeric' });

// Anulowane i przygotowane zapisują przyciski bota przy pierwszej pozycji, status w bazie zostaje 'nowe'
const stateOf = order => order.status === 'zrealizowane' ? 'zrealizowane'
    : order.pozycje[0]?.anulowal ? 'anulowane'
    : order.pozycje[0]?.przygotowal ? 'przygotowane' : 'nowe';

function prepare(order) {
    const state = stateOf(order);
    const first = order.pozycje[0] || {};
    const who = { zrealizowane: order.zrealizowal, anulowane: first.anulowal, przygotowane: first.przygotowal }[state];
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
        node('td', 'state', node('span', `tag ${o.state}`, o.state), ...(o.who ? [note(o.who)] : [])));
}

let orders = [];

function render() {
    const words = el('search').value.trim().toLowerCase();
    const status = el('status').value, month = el('month').value;
    const shown = orders.filter(o => (!words || o.text.includes(words)) && (!status || o.state === status) && (!month || o.month === month));
    const done = shown.filter(o => o.state === 'zrealizowane');
    el('summary').textContent = `Transakcji: ${shown.length} z ${orders.length}. Zrealizowanych: ${done.length}, razem ${fmt(done.reduce((sum, o) => sum + o.suma_min, 0))} DD.`;
    el('rows').replaceChildren(...shown.map(row));
    if (!shown.length) {
        const td = node('td', 'empty', orders.length ? 'Nic nie pasuje do wyszukiwania i filtrów.' : 'Nie ma jeszcze żadnych transakcji.');
        td.colSpan = 6;
        el('rows').append(node('tr', '', td));
    }
}

async function boot() {
    await requireMember();
    const rows = await loadAll('zamowienia', 'id,nick,pozycje,suma_min,suma_max,status,utworzono,zrealizowal');
    orders = rows.map(prepare).sort((a, b) => b.date - a.date || b.id - a.id);
    el('month').append(...[...new Set(orders.map(o => o.month))].map(m => new Option(m, m)));
    ['search', 'status', 'month'].forEach(id => el(id).addEventListener('input', render));
    render();
    el('boot').remove();
    el('app').hidden = false;
}

boot().catch(showBootError);
