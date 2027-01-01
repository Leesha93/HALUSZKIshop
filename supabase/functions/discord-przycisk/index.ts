// Przyciski „Przygotowane”, „Zrealizowane” i „Anuluj zamówienie” pod privem bota.
// Każde z nich powiadamia resztę tribu; na stałe w bazie zostaje dopiero zrealizowane.
// Po zrealizowaniu i anulowaniu bot gasi też przyciski pod wcześniejszymi privami o tym zamówieniu.
// Anulowane ma status 'nowe' i pozycje[0].anulowal, więc znika samo po 14 dniach jak niezrealizowane.
// Discord wywołuje tę funkcję (verify_jwt = false),
// więc jedyną przepustką jest podpis Discorda, a klikać może tylko aktywny członek tribu.
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };
const env = (k: string) => Deno.env.get(k)!.trim();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const bytes = (hex: string) => new Uint8Array((hex.match(/[0-9a-f]{2}/gi) ?? []).map((h) => parseInt(h, 16)));

let publicKey: CryptoKey | null = null;
async function discordKey() {
  if (publicKey) return publicKey;
  const res = await fetch("https://discord.com/api/v10/oauth2/applications/@me", {
    headers: { Authorization: `Bot ${env("DISCORD_BOT_TOKEN")}`, "User-Agent": "DiscordBot (https://discord.com, 1.0)" },
  });
  if (!res.ok) throw new Error(`Discord ${res.status}`);
  publicKey = await crypto.subtle.importKey("raw", bytes((await res.json()).verify_key), { name: "Ed25519" }, false, ["verify"]);
  return publicKey;
}

const db = async (path: string, init: RequestInit = {}) => {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${env("SUPABASE_URL")}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" },
  });
  if (!res.ok) throw new Error(`baza ${res.status}: ${await res.text()}`);
  return res.json();
};
const reply = (content: string) => json({ type: 4, data: { content, flags: 64 } }); // widzi tylko klikający
const button = (action: string, id: string, label: string, style: number) =>
  ({ type: 2, style, label, custom_id: `${action}:${id}` });
const row = (...buttons: unknown[]) => [{ type: 1, components: buttons }];
const openButtons = (id: string, prepared: boolean) => row(
  ...(prepared ? [] : [button("przygotowane", id, "Przygotowane", 1)]),
  button("zrealizowane", id, "Zrealizowane", 3),
  button("anuluj", id, "Anuluj zamówienie", 4),
);
// type 7: podmienia wiadomość, pod którą kliknięto
const update = (content: string, components: unknown[]) => json({ type: 7, data: { content: content.slice(0, 2000), components } });

// Priv do reszty tribu (bez klikającego). Gdy podane jest `close`, u wszystkich dopisuje tę linię
// i zabiera przyciski pod starszymi privami o zamówieniu (poza klikniętą wiadomością).
async function notify(
  clicker: string, content: string, components: unknown[],
  close?: { id: string; line: string; clicked: string },
) {
  const members: { discord_id: string }[] = await db("czlonkowie?select=discord_id&aktywny=is.true");
  const discord = async (path: string, body?: unknown, method = body ? "POST" : "GET") => {
    const res = await fetch("https://discord.com/api/v10" + path, {
      method,
      headers: { Authorization: `Bot ${env("DISCORD_BOT_TOKEN")}`, "Content-Type": "application/json", "User-Agent": "DiscordBot (https://discord.com, 1.0)" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`Discord ${res.status}: ${await res.text()}`);
    return res.json();
  };
  const results = await Promise.allSettled(members.map(async (m) => {
    const dm = await discord("/users/@me/channels", { recipient_id: m.discord_id });
    // Najpierw powiadomienie, bo jest ważniejsze niż gaszenie starych przycisków
    if (m.discord_id !== clicker) {
      await discord(`/channels/${dm.id}/messages`, { content, allowed_mentions: { parse: [] }, components });
    }
    if (!close) return;
    // deno-lint-ignore no-explicit-any
    const history: any[] = await discord(`/channels/${dm.id}/messages?limit=100`);
    for (const msg of history) {
      // deno-lint-ignore no-explicit-any
      const ids: string[] = (msg.components ?? []).flatMap((r: any) => r.components ?? []).map((c: any) => c.custom_id ?? "");
      if (msg.id === close.clicked || !ids.some((c) => c.endsWith(`:${close.id}`))) continue;
      await discord(`/channels/${dm.id}/messages/${msg.id}`, {
        content: `${msg.content}\n\n${close.line}`.slice(0, 2000), allowed_mentions: { parse: [] }, components: [],
      }, "PATCH");
    }
  }));
  results.forEach((r) => r.status === "rejected" && console.error(r.reason));
}

Deno.serve(async (req: Request) => {
  try {
    const raw = await req.text();
    const signature = req.headers.get("x-signature-ed25519") ?? "";
    const time = req.headers.get("x-signature-timestamp") ?? "";
    const valid = signature.length === 128 && await crypto.subtle.verify(
      "Ed25519", await discordKey(), bytes(signature), new TextEncoder().encode(time + raw),
    );
    if (!valid) return new Response("zły podpis", { status: 401 });

    const body = JSON.parse(raw);
    if (body.type === 1) return json({ type: 1 }); // sprawdzenie adresu przez Discorda
    const [, action, id] = /^(przygotowane|zrealizowane|anuluj|anuluj_tak|wroc):(\d+)$/.exec(body.data?.custom_id ?? "") ?? [];
    if (body.type !== 3 || !id) return reply("Nie znam tej akcji.");

    const user = String(body.user?.id ?? body.member?.user?.id ?? "").replace(/\D/g, "");
    const [member] = await db(`czlonkowie?select=nick&aktywny=is.true&discord_id=eq.${user}`);
    if (!member) return reply("Tylko dla tribu.");

    const read = async () => (await db(`zamowienia?select=nick,status,pozycje,zrealizowal&id=eq.${id}`))[0];
    const gone = () => reply("Tego zamówienia już nie ma w bazie (niezrealizowane znikają po 14 dniach).");
    // Zamknięte zamówienie (zrealizowane albo anulowane): dopisz kto i zabierz przyciski
    // deno-lint-ignore no-explicit-any
    const closed = (o: any) => {
      const line = o.status === "zrealizowane" ? `✅ Zrealizowane (${o.zrealizowal})`
        : o.pozycje[0].anulowal ? `❌ Anulowane (${o.pozycje[0].anulowal})` : null;
      return line && update(`${body.message.content}\n\n${line}`, []);
    };

    const current = await read();
    if (!current) return gone();
    const done = closed(current);
    if (done) return done;
    const [first, ...rest] = current.pozycje;
    const open = `zamowienia?id=eq.${id}&status=eq.nowe&pozycje->0->>anulowal=is.null`;

    // Najpierw potwierdzenie, żeby przypadkowe kliknięcie niczego nie anulowało
    if (action === "anuluj") {
      return update(body.message.content, row(
        button("anuluj_tak", id, "Tak, anuluj zamówienie", 4),
        button("wroc", id, "Wróć", 2),
      ));
    }
    if (action === "wroc") return update(body.message.content, openButtons(id, Boolean(first.przygotowal)));

    // Discord czeka na odpowiedź tylko 3 s, więc privy idą w tle
    const tell = (content: string, components: unknown[], line?: string) =>
      EdgeRuntime.waitUntil(notify(
        user, `${content}\nNick: \`${current.nick}\``, components,
        line ? { id, line, clicked: String(body.message.id) } : undefined,
      ).catch(console.error));

    if (action === "przygotowane") {
      // Kto przygotował, zapisujemy przy pierwszej pozycji. Filtr pilnuje, żeby powiadomienie poszło tylko raz.
      const [marked] = await db(`${open}&pozycje->0->>przygotowal=is.null`, {
        method: "PATCH",
        body: JSON.stringify({ pozycje: [{ ...first, przygotowal: member.nick }, ...rest] }),
      });
      if (marked) tell(`🛠️ **Zamówienie nr ${id} przygotowane** (${member.nick})`, openButtons(id, true));
      const after = marked ?? await read();
      if (!after) return gone();
      return closed(after) ||
        update(`${body.message.content}\n\n🛠️ Przygotowane (${after.pozycje[0].przygotowal ?? "ktoś z tribu"})`, openButtons(id, true));
    }

    const cancel = action === "anuluj_tak";
    const [changed] = await db(open, {
      method: "PATCH",
      body: JSON.stringify(cancel
        // nowy odcisk: klient może od razu zamówić to samo jeszcze raz
        ? { pozycje: [{ ...first, anulowal: member.nick }, ...rest], odcisk: `anulowane:${id}` }
        : { status: "zrealizowane", zrealizowano: new Date().toISOString(), zrealizowal: member.nick }),
    });
    // `changed` jest tylko przy pierwszym kliknięciu, więc powiadomienie idzie raz
    if (changed) {
      const [icon, word] = cancel ? ["❌", "anulowane"] : ["✅", "zrealizowane"];
      tell(`${icon} **Zamówienie nr ${id} ${word}** (${member.nick})`, [],
        `${icon} ${cancel ? "Anulowane" : "Zrealizowane"} (${member.nick})`);
    }
    const after = changed ?? await read();
    return after ? closed(after) || reply("Nie udało się, kliknij jeszcze raz.") : gone();
  } catch (e) {
    console.error(e);
    return json({ error: "błąd" }, 500);
  }
});
