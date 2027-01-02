// Zamówienie z koszyka sklepiku. Publiczne (verify_jwt = false), więc samo pilnuje danych i limitów.
// Ceny gotowych wariantów bierze z tabeli `oferty`, a tribowi dopisuje minimalną z kalkulatora serwera.
// Privy dostają wszyscy aktywni członkowie tribu; TYLKO_ADMIN = true zawęża je do admina na czas prób.
const TYLKO_ADMIN = false;
const STATS = ["HP", "STAM", "WH", "DMG", "OX", "FOOD"];
const STAT_PL: Record<string, string> = { HP: "zdrowie", STAM: "stamina", WH: "waga", DMG: "obrażenia", OX: "tlen", FOOD: "jedzenie" };
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const env = (k: string) => Deno.env.get(k)!.trim();

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
const db = async (path: string, init: RequestInit = {}) => {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${env("SUPABASE_URL")}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error(`baza ${res.status}: ${await res.text()}`);
  return res.status === 204 ? null : res.json();
};
const sha = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
const fmt = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const range = (a: number, b: number) => (a === b ? `${fmt(a)} DD` : `${fmt(a)}–${fmt(b)} DD`);
const int = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

// Ten sam sposób dobierania ceny bazowej gatunku co w sklepiku (app.js, pricingInfo)
function speciesPrice(name: string, species: Row[]) {
  const names = [...new Set(species.map((s) => s.gatunek.toUpperCase()))].sort((a, b) => b.length - a.length);
  const found = names.find((n) => name.startsWith(n));
  if (!found) return null;
  const variant = name.slice(found.length).replace(/^[- ]+/, "").trim();
  const rows = species.filter((s) => s.gatunek.toUpperCase() === found && s.cena_bazowa);
  const words = (v: string) => v.toUpperCase().split(/[- ]+/).filter(Boolean).sort().join(" ");
  const flat = (v: string) => v.toUpperCase().replace(/[- ]/g, "");
  const base = rows.find((r) => !r.wariant);
  const hit = variant
    ? rows.find((r) => r.wariant && words(r.wariant) === words(variant)) ??
      rows.find((r) => r.wariant && (flat(variant).includes(flat(r.wariant)) || flat(r.wariant).includes(flat(variant))))
    : base;
  return (hit ?? base ?? rows.find((r) => /DLC/i.test(r.wariant)))?.cena_bazowa ?? null;
}

async function calculator(shop: number, lvl: number, neutered: boolean, traits: number[]) {
  try {
    const dane: Record<string, unknown> = { dino_price_shop: shop, dino_lvl: lvl };
    if (neutered) dane.dino_neutered = "1";
    traits.forEach((t, i) => { dane[`dino_traits_${i + 1}`] = t; });
    const res = await fetch("https://mroczne-zakamarki.pl/", {
      method: "POST",
      body: new URLSearchParams({ arksa_calc: JSON.stringify(dane) }),
      signal: AbortSignal.timeout(8000),
    });
    const cena = JSON.parse(await res.json());
    const min = parseInt(cena.dino_price_min), sug = parseInt(cena.dino_price_sugested);
    return res.ok && min > 0 && sug > 0 ? { min, sug } : null;
  } catch (e) {
    console.error("kalkulator", e);
    return null;
  }
}

// Sprawdza pozycję z przeglądarki i wylicza ją na nowo. Zwraca null, gdy coś się nie zgadza.
function readItem(p: Row, offers: Row[]) {
  if (!p || typeof p.dino !== "string" || !int(p.ile, 1, 10) || !int(p.baza, 0, 5000)) return null;
  let variants = offers.filter((o) => o.dinek.trim().toUpperCase() === p.dino);
  if (!variants.length) return null;
  const mutOf = (o: Row, s: string) => o[`mut_${s.toLowerCase()}`] ?? 0;
  const mutSum = (o: Row) => STATS.reduce((sum, s) => sum + mutOf(o, s), 0);
  // Gatunek w dwóch kategoriach ma dwa cenniki. Sklepik przysyła `typ`; kod HZ1 od bota go nie ma,
  // więc wtedy kategorię wskazuje cena gotowego wariantu, którą widział klient.
  const types = [...new Set(variants.map((o) => o.typ))];
  if (types.length > 1) {
    const fits = (o: Row) =>
      o.lvl - mutSum(o) === p.baza && STATS.every((s) => mutOf(o, s) === (p.mut?.[s] ?? 0)) &&
      [o.cena, Math.ceil((o.cena * 0.8) / 100) * 100].includes(p.widzial?.min);
    const typ = types.includes(p.typ) ? p.typ : variants.find(fits)?.typ ?? types[0];
    variants = variants.filter((o) => o.typ === typ);
  }
  if (!variants.some((o) => o.lvl - mutSum(o) === p.baza)) return null;
  const mut: Record<string, number> = {};
  for (const s of STATS) {
    const v = p.mut?.[s] ?? 0;
    if (v !== 0 && !variants.some((o) => mutOf(o, s) === v)) return null;
    mut[s] = v;
  }
  const match = variants.find((o) => o.lvl - mutSum(o) === p.baza && STATS.every((s) => mutOf(o, s) === mut[s]));
  const forced = Boolean(match?.kastrat) || STATS.some((s) => mut[s] >= 100);
  const voluntary = p.kastrat === true && !forced;
  let min: number, max: number;
  if (match) {
    min = max = voluntary ? Math.ceil((match.cena * 0.8) / 100) * 100 : match.cena;
  } else {
    // Spoza listy nie ma ceny z oferty: zostają widełki, które klient widział
    if (!int(p.widzial?.min, 1, 1e7) || !int(p.widzial?.sug, p.widzial.min, 1e7)) return null;
    min = p.widzial.min;
    max = p.widzial.sug;
  }
  return {
    dino: p.dino as string, ile: p.ile as number, baza: p.baza as number, mut,
    lvl: p.baza + STATS.reduce((sum, s) => sum + mut[s], 0),
    kastrat: forced || voluntary, wymuszony: forced, z_oferty: Boolean(match), min, max,
    plec: ["samiec", "samica"].includes(p.plec) ? p.plec as string : null,
    wiek: ["dorosly", "wyklucie"].includes(p.wiek) ? p.wiek as string : null,
    minimalna: null as number | null,
  };
}
type Item = NonNullable<ReturnType<typeof readItem>>;

// Jedna pozycja = jeden embed (ramka), w stylu skopiowanego zamówienia ze sklepiku.
// Discord: do 10 embedów i 6000 znaków na wiadomość, a zamówienie ma do 10 sztuk, więc mieści się w jednej.
function embed(i: Item) {
  // kolejność jak w sklepiku
  const muts = ["HP", "DMG", "STAM", "WH", "OX", "FOOD"].filter((s) => i.mut[s]);
  const total = muts.reduce((sum, s) => sum + i.mut[s], 0);
  const below = i.minimalna !== null && i.min < i.minimalna;
  const price = i.min === i.max ? `${fmt(i.min)} DD` : `${fmt(i.min)} – ${fmt(i.max)} DD`;
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
  const blocks = [
    [
      i.ile > 1 && `🔢 **Ilość:** ${i.ile}`,
      `📊 **Poziom całkowity:** ${i.lvl} LVL (Baza: ${i.baza} LVL)`,
      `💰 **Cena:** ${price}${i.ile > 1 ? " za sztukę" : ""}${i.z_oferty ? "" : " (Wycena automatyczna)"}`,
      i.minimalna === null
        ? "🧮 **Cena minimalna:** do sprawdzenia"
        : `🧮 **Cena minimalna (kalkulator):** ${fmt(i.minimalna)} DD`,
      below && "⚠️ **PONIŻEJ MINIMUM**",
      i.plec && `🧬 **Płeć:** ${i.plec === "samiec" ? "Samiec ♂" : "Samica ♀"}`,
      i.wiek && `🐣 **Postać:** ${i.wiek === "dorosly" ? "Dorosły" : "Do wyklucia na miejscu"}`,
      i.kastrat && `✂️ **Kastrat:** TAK${i.wymuszony ? " (Wymagany)" : ""}`,
    ],
    muts.length
      ? [`🛠️ **Konfiguracja mutacji (+${total} pkt):**`, ...muts.map((s) => `• **${cap(STAT_PL[s])}:** +${i.mut[s]} pkt`)]
      : ["🛠️ **Mutacje:** brak"],
  ];
  return {
    title: `🦖 Stworzenie: ${i.dino}`,
    description: blocks.map((b) => b.filter(Boolean).join("\n")).join("\n\n"),
    // pasek z boku: czerwony poniżej minimum, żółty spoza listy, zielony gotowy wariant
    color: below ? 0xed4245 : i.z_oferty ? 0x57f287 : 0xfee75c,
  };
}

async function notify(id: number, content: string, embeds: unknown[], adminOnly: boolean) {
  const members: Row[] = await db(`czlonkowie?select=discord_id&aktywny=is.true${adminOnly ? "&rola=eq.admin" : ""}`);
  const discord = async (path: string, body: unknown) => {
    const res = await fetch("https://discord.com/api/v10" + path, {
      method: "POST",
      headers: { Authorization: `Bot ${env("DISCORD_BOT_TOKEN")}`, "Content-Type": "application/json", "User-Agent": "DiscordBot (https://discord.com, 1.0)" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`Discord ${res.status}: ${await res.text()}`);
    return res.json();
  };
  const results = await Promise.allSettled(members.map(async (m) => {
    const dm = await discord("/users/@me/channels", { recipient_id: m.discord_id });
    await discord(`/channels/${dm.id}/messages`, {
      content,
      embeds,
      allowed_mentions: { parse: [] },
      components: [{ type: 1, components: [
        { type: 2, style: 1, label: "Przygotowane", custom_id: `przygotowane:${id}` },
        { type: 2, style: 3, label: "Zrealizowane", custom_id: `zrealizowane:${id}` },
        { type: 2, style: 4, label: "Anuluj zamówienie", custom_id: `anuluj:${id}` },
      ] }],
    });
  }));
  results.forEach((r) => r.status === "rejected" && console.error(r.reason));
  return results.some((r) => r.status === "fulfilled");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "zła metoda" }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 10000) return json({ error: "zamówienie jest za duże" }, 400);
    const body = JSON.parse(raw);
    // Bot tribu („Dodaj zamówienie” i /z w discord-przycisk): przedstawia się kluczem serwisowym
    // i nie podlega limitom na adres. Nick „PRÓBA…” od bota idzie tylko do admina.
    const bot = req.headers.get("x-bot") === env("SUPABASE_SERVICE_ROLE_KEY");
    if (body.www) return json({ numer: 0, wyslano: true }); // pole-pułapka na boty
    const nick = typeof body.nick === "string" ? body.nick.trim() : "";
    // deno-lint-ignore no-control-regex
    if (nick.length < 2 || nick.length > 32 || /[\x00-\x1f`@<>]|:\/\/|discord\.gg/i.test(nick)) {
      return json({ error: "Wpisz nick z Discorda (2–32 znaki, bez linków i oznaczeń)." }, 400);
    }
    // Prywatny kod klienta do „Moje zamówienia”; zapisujemy tylko skrót
    const code = typeof body.kod === "string" && /^[0-9a-f]{32}$/.test(body.kod) ? body.kod : null;
    const list = Array.isArray(body.pozycje) ? body.pozycje : [];
    const [offers, species]: Row[][] = await Promise.all([
      db("oferty?select=*"),
      db("gatunki?select=gatunek,wariant,cena_bazowa"),
    ]);
    const items = list.slice(0, 10).map((p: Row) => readItem(p, offers));
    if (!list.length || list.length > 10 || items.some((i) => !i) || items.reduce((s, i) => s + i!.ile, 0) > 10) {
      return json({ error: "Koszyk jest nieaktualny albo ma więcej niż 10 sztuk. Odśwież stronę i spróbuj ponownie." }, 400);
    }
    const order = items as Item[];
    const sumMin = order.reduce((s, i) => s + i.min * i.ile, 0);
    const sumMax = order.reduce((s, i) => s + i.max * i.ile, 0);
    const fingerprint = await sha(JSON.stringify([nick.toLowerCase(), order]));
    const source = bot && /^dc:\d+$/.test(body.zrodlo ?? "") ? body.zrodlo as string : null;
    if (bot) {
      // Ta sama wiadomość drugi raz albo klient już wysłał to z koszyka
      const [same]: Row[] = await db(
        `zamowienia?select=id&or=(${source ? `odcisk.eq.${source},` : ""}and(odcisk.eq.${fingerprint},status.eq.nowe))&limit=1`,
      );
      if (same) return json({ numer: same.id, wyslano: true, juz_bylo: true });
    }
    const ip = bot ? crypto.randomUUID() : await sha(env("SUPABASE_SERVICE_ROLE_KEY") + (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim());
    const [saved]: Row[] = await db("rpc/dodaj_zamowienie", {
      method: "POST",
      body: JSON.stringify({
        p_nick: nick, p_pozycje: order, p_suma_min: sumMin, p_suma_max: sumMax, p_ip: ip,
        p_odcisk: source ?? fingerprint,
      }),
    });
    if (saved.blad === "za_szybko") return json({ error: "Poczekaj 2 minuty przed kolejnym zamówieniem." }, 429);
    if (saved.blad) return json({ error: "Limit zamówień na dziś. Skopiuj zamówienie i wyślij je na Discordzie." }, 429);
    if (saved.powtorka) return json({ numer: saved.numer, wyslano: true });
    // Od razu, żeby zamówienie było widać u klienta, zanim policzy się kalkulator i wyjdą privy
    if (code) {
      await db(`zamowienia?id=eq.${saved.numer}`, { method: "PATCH", body: JSON.stringify({ kod_skrot: await sha(code) }) });
    }

    await Promise.all(order.map(async (i) => {
      const shop = speciesPrice(i.dino, species);
      const traits = STATS.map((s) => i.mut[s]).filter(Boolean);
      i.minimalna = shop ? (await calculator(shop, i.lvl, i.kastrat, traits))?.min ?? null : null;
    }));
    await db(`zamowienia?id=eq.${saved.numer}`, { method: "PATCH", body: JSON.stringify({ pozycje: order }) });

    // Nagłówek i suma zostają w treści (widać je w podglądzie powiadomienia na telefonie);
    // przyciski w discord-przycisk zmieniają tylko treść, więc ramki z pozycjami zostają.
    const sent = await notify(
      saved.numer,
      `📦 **HALUSZKI SHOP — ZAMÓWIENIE nr ${saved.numer}**\nNick: \`${nick}\`\n💰 **Suma: ${range(sumMin, sumMax)}**`,
      order.map(embed),
      TYLKO_ADMIN || (bot && /^pr[óo]ba/i.test(nick)),
    );
    return json({ numer: saved.numer, wyslano: sent });
  } catch (e) {
    console.error(e);
    return json({ error: "Nie udało się wysłać zamówienia. Skopiuj je i wyślij na Discordzie." }, 500);
  }
});
