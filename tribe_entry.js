// Dyskretne wejście do Strefy tribu. Przycisk widzi tylko zalogowany członek tribu,
// a na nowym urządzeniu wchodzi się przez przytrzymanie logo przez 2 sekundy.
function useTribeEntry() {
    const tribeMember = Vue.ref(false);

    const loadScript = src => new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
    });

    // Klient bez zapisanej sesji nie pobiera nic dodatkowego. Sama sesja nie wystarcza
    // (zalogować przez Discorda może się każdy), więc pytamy bazę o listę członków.
    const checkMember = async () => {
        try {
            const key = 'sb-' + new URL(SUPABASE_URL).hostname.split('.')[0] + '-auth-token';
            if (!localStorage.getItem(key)) return void (tribeMember.value = false);
            if (!window.supabase) await loadScript('tribe/supabase-js.min.js');
            const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce', detectSessionInUrl: false } });
            const { data: { session } } = await db.auth.getSession();
            const discordId = session?.user.identities?.find(i => i.provider === 'discord')?.id;
            if (!discordId) return void (tribeMember.value = false);
            const { data } = await db.from('czlonkowie').select('discord_id').eq('discord_id', discordId).maybeSingle();
            tribeMember.value = !!data
                || !!(await db.from('goscie').select('discord_id').eq('discord_id', discordId).maybeSingle()).data;
        } catch (e) {
            tribeMember.value = false;
        }
    };

    let timer = null;
    let start = null;
    let opened = false;

    const logoRelease = () => { clearTimeout(timer); timer = null; };
    const logoPress = e => {
        logoRelease();
        opened = false;
        if (e.button !== 0) return;
        start = { x: e.clientX, y: e.clientY };
        timer = setTimeout(() => { opened = true; location.assign('tribe/'); }, 2000);
    };
    const logoMove = e => {
        if (timer && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 12) logoRelease();
    };
    // Puszczenie po przytrzymaniu nie może zadziałać jak zwykłe kliknięcie logo
    const logoClick = goHome => { if (!opened) goHome(); opened = false; };

    checkMember();
    // Powrót przyciskiem „wstecz” przywraca stronę z pamięci, np. po wylogowaniu w strefie
    window.addEventListener('pageshow', e => { if (e.persisted) { opened = false; checkMember(); } });

    return { tribeMember, logoPress, logoMove, logoRelease, logoClick };
}
