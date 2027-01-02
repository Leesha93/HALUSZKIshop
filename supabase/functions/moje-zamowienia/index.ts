// „Moje zamówienia” w sklepiku. Publiczne (verify_jwt = false): jedyną przepustką jest prywatny kod klienta,
// w bazie leży tylko jego skrót. Z tym samym kodem klient może anulować swoje zamówienie, dopóki nie jest
// zrealizowane (pozycje[0].anulowal = "klient", resztę robi wyzwalacz w bazie), a tribe dostaje priv. Nie oddaje numeru zamówienia, nicku, osób z tribu ani ceny minimalnej.
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const env = (k: string) => Deno.env.get(k)!.trim();
const sha = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const db = async (path: string, init: RequestInit = {}) => {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${env("SUPABASE_URL")}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" },
  });
  if (!res.ok) throw new Error(`baza ${res.status}: ${await res.text()}`);
  return res.json();
};

// Jak po anulowaniu z bota (discord-przycisk): priv do tribu i zgaszone przyciski pod starszymi privami.
async function notify(id: number, nick: string) {
  // Zamówienie próbne (nick „PRÓBA…”) idzie tylko do admina
  const members: Row[] = await db(`czlonkowie?select=discord_id&aktywny=is.true${/^pr[óo]ba/i.test(nick) ? "&rola=eq.admin" : ""}`);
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
    await discord(`/channels/${dm.id}/messages`, {
      content: `❌ **Zamówienie nr ${id} anulowane** (przez klienta)\nNick: \`${nick}\``, allowed_mentions: { parse: [] },
    });
    const history: Row[] = await discord(`/channels/${dm.id}/messages?limit=100`);
    for (const msg of history) {
      const ids: string[] = (msg.components ?? []).flatMap((r: Row) => r.components ?? []).map((c: Row) => c.custom_id ?? "");
      if (!ids.some((c) => c.endsWith(`:${id}`))) continue;
      await discord(`/channels/${dm.id}/messages/${msg.id}`, {
        content: `${msg.content}\n\n❌ Anulowane (klient)`.slice(0, 2000), allowed_mentions: { parse: [] }, components: [],
      }, "PATCH");
    }
  }));
  results.forEach((r) => r.status === "rejected" && console.error(r.reason));
}

// Zamówienie wskazuje data złożenia (to ją widzi klient), ale tylko wśród zamówień z jego kodami
async function cancel(hashes: string[], kiedy: string) {
  const own = `kod_skrot=in.(${hashes.join(",")})&utworzono=eq.${encodeURIComponent(kiedy)}`;
  const [order]: Row[] = await db(`zamowienia?select=id,nick,status,pozycje&${own}&limit=1`);
  if (!order) return json({ error: "Nie widzę tego zamówienia. Odśwież listę." }, 404);
  if (order.status === "anulowane") return json({ ok: true });
  const [first, ...rest] = order.pozycje as Row[];
  // Filtr pilnuje zamówienia zrealizowanego w międzyczasie i podwójnego powiadomienia
  const [changed]: Row[] = await db(`zamowienia?id=eq.${order.id}&status=eq.nowe&pozycje->0->>anulowal=is.null`, {
    method: "PATCH",
    // nowy odcisk: klient może od razu zamówić to samo jeszcze raz
    body: JSON.stringify({ pozycje: [{ ...first, anulowal: "klient" }, ...rest], odcisk: `anulowane:${order.id}` }),
  });
  if (!changed) return json({ error: "Tego zamówienia nie można już anulować. Odśwież listę." }, 409);
  EdgeRuntime.waitUntil(notify(order.id, order.nick).catch(console.error));
  return json({ ok: true });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "zła metoda" }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 1000) return json({ error: "zły kod" }, 400);
    const { kody, anuluj } = JSON.parse(raw);
    if (!Array.isArray(kody) || !kody.length || kody.length > 5 || !kody.every((k) => /^[0-9a-f]{32}$/.test(k))) {
      return json({ error: "zły kod" }, 400);
    }
    const hashes = await Promise.all(kody.map(sha));
    if (anuluj !== undefined) {
      if (typeof anuluj !== "string" || !/^[\d\-T:.+Z]{20,40}$/.test(anuluj)) return json({ error: "złe zamówienie" }, 400);
      return await cancel(hashes, anuluj);
    }
    const rows: Row[] = await db(
      `zamowienia?select=status,utworzono,anulowano,pozycje,suma_min,suma_max&kod_skrot=in.(${hashes.join(",")})&order=utworzono.desc&limit=50`,
    );
    const dni = (n: number) => Date.now() - n * 24 * 3600 * 1000;
    const orders = rows
      // Niezrealizowane starsze niż 14 dni i anulowane ponad 48 godzin temu czekają tylko na skasowanie
      .filter((o) => o.status === "zrealizowane" ||
        (o.status === "anulowane" ? Date.parse(o.anulowano) > dni(2) : Date.parse(o.utworzono) > dni(14)))
      .map((o) => ({
        kiedy: o.utworzono,
        status: o.status === "zrealizowane" ? "zrealizowane"
          : o.status === "anulowane" ? "anulowane"
          : o.pozycje[0]?.przygotowal ? "przygotowane" : "wyslane",
        min: o.suma_min,
        max: o.suma_max,
        pozycje: (o.pozycje as Row[]).map((p) => ({ dino: p.dino, ile: p.ile, lvl: p.lvl })),
      }));
    return json({ zamowienia: orders });
  } catch (e) {
    console.error(e);
    return json({ error: "Coś poszło nie tak. Spróbuj za chwilę." }, 500);
  }
});
