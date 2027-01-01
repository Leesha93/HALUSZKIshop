// Strefa tribu: logowanie przez Discorda. Dostępu do danych pilnuje baza (RLS),
// ta strona tylko pokazuje odpowiedni widok.
const el = id => document.getElementById(id);
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce' } });

function show(view, error) {
    ['loading', 'login', 'stranger', 'member'].forEach(v => { el('view-' + v).hidden = v !== view; });
    el('logout').hidden = view !== 'stranger' && view !== 'member';
    el('error').hidden = !error;
    el('error').textContent = error || '';
    el('login').disabled = false;
}

async function start() {
    // Discord odsyła błąd (np. odmowę zgody) w adresie strony
    const params = new URLSearchParams(location.search || location.hash.slice(1));
    const denied = params.has('error');

    const { data: { session }, error: sessionError } = await db.auth.getSession();
    if (denied || params.has('code')) history.replaceState(null, '', location.pathname);
    if (!session) {
        return show('login', denied || sessionError ? 'Logowanie nie powiodło się. Spróbuj jeszcze raz.' : '');
    }

    const { data: members, error } = await db.from('czlonkowie').select('discord_id,nick,rola,aktywny').order('nick');
    if (error) {
        show('login', 'Nie udało się sprawdzić dostępu. Odśwież stronę za chwilę.');
        el('logout').hidden = false;
        return;
    }

    const identity = (session.user.identities || []).find(i => i.provider === 'discord');
    const discordId = identity ? identity.id : '';
    const me = members.find(m => m.discord_id === discordId);
    if (!me) {
        el('stranger-id').textContent = discordId || 'brak konta Discord';
        return show('stranger');
    }

    el('member-name').textContent = me.nick;
    el('members').replaceChildren(...members.filter(m => m.aktywny).map(m => {
        const li = document.createElement('li');
        const role = document.createElement('span');
        role.className = 'muted';
        role.textContent = m.rola === 'admin' ? 'admin' : '';
        li.append(m.nick, role);
        return li;
    }));
    show('member');
}

el('login').addEventListener('click', async () => {
    el('login').disabled = true;
    const { error } = await db.auth.signInWithOAuth({
        provider: 'discord',
        options: { redirectTo: location.origin + location.pathname }
    });
    if (error) show('login', 'Nie udało się otworzyć logowania Discorda.');
});

el('logout').addEventListener('click', async () => {
    await db.auth.signOut({ scope: 'local' });
    show('login');
});

start().catch(() => show('login', 'Coś poszło nie tak. Odśwież stronę.'));
