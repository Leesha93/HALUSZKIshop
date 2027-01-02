// Przyciski „Przygotowane”, „Zrealizowane” i „Anuluj zamówienie” pod privem bota.
// Każde z nich powiadamia resztę tribu; na stałe w bazie zostaje dopiero zrealizowane.
// Po zrealizowaniu i anulowaniu bot gasi też przyciski pod wcześniejszymi privami o tym zamówieniu.
// Anulujący trafia do pozycje[0].anulowal; baza sama ustawia status „anulowane” i kasuje wpis po 48 godzinach.
// Obsługuje też komendy „Dodaj zamówienie” (pod wiadomością) i /z: czytają kod HZ1 ze skopiowanego
// zamówienia i przekazują je do funkcji `zamowienie`.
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

const isTest = (nick: string) => /^pr[óo]ba/i.test(nick);

// Kod ze sklepiku (koszyk.js, orderCode): dino~ile~baza~mutacje~flagi~min~sug, pozycje po średniku.
// Mutacje idą w kolejności MAIN_STATS z app.js, innej niż STATS.
const CODE_STATS = ["HP", "DMG", "STAM", "WH", "OX", "FOOD"];
const readCode = (text: string) =>
  [...text.matchAll(/HZ1:([^`\n]+)/g)].flatMap((m) => m[1].split(";")).map((part) => {
    const [dino, ile, baza, muts = "", flags = "", min, sug] = part.split("~");
    const points = muts.split(".");
    return {
      dino, ile: Number(ile), baza: Number(baza),
      mut: Object.fromEntries(CODE_STATS.map((s, i) => [s, Number(points[i] ?? 0)])),
      kastrat: flags.includes("k"),
      plec: flags.includes("s") ? "samiec" : flags.includes("f") ? "samica" : null,
      wiek: flags.includes("d") ? "dorosly" : flags.includes("w") ? "wyklucie" : null,
      widzial: { min: Number(min), sug: Number(sug) },
    };
  });

// Nick trafia do bazy i privów, więc bez znaków, które funkcja `zamowienie` odrzuca
const cleanNick = (nick: unknown) =>
  // deno-lint-ignore no-control-regex
  String(nick ?? "").replace(/[\x00-\x1f`@<>*]|:\/\/|discord\.gg/gi, "").trim().slice(0, 32).trim();

// Zwraca tekst odpowiedzi dla klikającego
// deno-lint-ignore no-explicit-any
async function addOrder(data: any): Promise<string> {
  const option = (name: string) => data.options?.find((o: { name: string }) => o.name === name)?.value;
  const message = data.type === 3 ? data.resolved?.messages?.[data.target_id] : null;
  const forwarded = message?.message_snapshots?.[0]?.message;
  let text: string = message ? message.content || forwarded?.content || "" : String(option("kod") ?? "");
  // Za długie wklejenie Discord zamienia w plik message.txt
  const file = (message?.attachments?.length ? message : forwarded)?.attachments
    ?.find((a: { filename: string }) => a.filename === "message.txt");
  if (!text.includes("HZ1:") && file?.url.startsWith("https://cdn.discordapp.com/") && file.size < 20000) {
    text = await (await fetch(file.url)).text();
  }
  const items = readCode(text);
  if (!items.length) return "Nie widzę kodu zamówienia (linijka z `HZ1:`). Klient musi skopiować je ze sklepiku przyciskiem.";

  const author = forwarded ? null : message?.author;
  const nick = [option("nick"), /^Nick:\s*(.+)$/m.exec(text)?.[1], author?.global_name, author?.username]
    .map(cleanNick).find((n) => n.length >= 2);
  if (!nick) return "Nie wiem, od kogo to zamówienie. Użyj `/z` i dopisz nick.";

  const res = await fetch(`${env("SUPABASE_URL")}/functions/v1/zamowienie`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-bot": env("SUPABASE_SERVICE_ROLE_KEY") },
    body: JSON.stringify({ nick, pozycje: items, zrodlo: message ? `dc:${data.target_id}` : undefined }),
    signal: AbortSignal.timeout(60000),
  });
  const saved = await res.json();
  if (!res.ok) return `Nie dodane. ${saved.error}`;
  if (saved.juz_bylo) return `To zamówienie jest już na liście: nr ${saved.numer}.`;
  return `✅ Dodane zamówienie nr ${saved.numer}\nNick: \`${nick}\`` +
    (saved.wyslano ? "" : "\n⚠️ Bot nie dostarczył privów.");
}

// deno-lint-ignore no-explicit-any
async function command(body: any, user: string) {
  let content: string;
  try {
    const [member] = await db(`czlonkowie?select=nick&aktywny=is.true&discord_id=eq.${user}`);
    content = member ? await addOrder(body.data) : "Tylko dla tribu.";
  } catch (e) {
    console.error(e);
    content = "Nie udało się dodać zamówienia. Spróbuj jeszcze raz.";
  }
  const res = await fetch(`https://discord.com/api/v10/webhooks/${body.application_id}/${body.token}/messages/@original`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "User-Agent": "DiscordBot (https://discord.com, 1.0)" },
    body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
  });
  if (!res.ok) console.error(`Discord ${res.status}: ${await res.text()}`);
}

// Priv do reszty tribu (bez klikającego). Gdy podane jest `close`, u wszystkich dopisuje tę linię
// i zabiera przyciski pod starszymi privami o zamówieniu (poza klikniętą wiadomością).
async function notify(
  clicker: string, content: string, components: unknown[],
  close?: { id: string; line: string; clicked: string },
  adminOnly = false,
) {
  const members: { discord_id: string }[] = await db(`czlonkowie?select=discord_id&aktywny=is.true${adminOnly ? "&rola=eq.admin" : ""}`);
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
    const user = String(body.user?.id ?? body.member?.user?.id ?? "").replace(/\D/g, "");
    if (body.type === 2) {
      // Dodawanie trwa dłużej niż 3 s, więc najpierw „myślę…” widoczne tylko dla klikającego
      EdgeRuntime.waitUntil(command(body, user).catch(console.error));
      return json({ type: 5, data: { flags: 64 } });
    }
    const [, action, id] = /^(przygotowane|zrealizowane|anuluj|anuluj_tak|wroc):(\d+)$/.exec(body.data?.custom_id ?? "") ?? [];
    if (body.type !== 3 || !id) return reply("Nie znam tej akcji.");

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
        isTest(current.nick),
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
