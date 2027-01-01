// Przyciski „Przygotowane” i „Zrealizowane” pod privem bota.
// „Przygotowane” tylko powiadamia resztę tribu; na stałe w bazie zostaje dopiero zrealizowane.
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
const button = (id: string) => ({ type: 2, style: 3, label: "Zrealizowane", custom_id: `zrealizowane:${id}` });
// type 7: podmienia wiadomość, pod którą kliknięto
const update = (content: string, components: unknown[]) => json({ type: 7, data: { content: content.slice(0, 2000), components } });

// Priv do reszty tribu (bez klikającego)
async function notify(id: string, clicker: string, content: string) {
  const members: { discord_id: string }[] = await db(`czlonkowie?select=discord_id&aktywny=is.true&discord_id=neq.${clicker}`);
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
      content, allowed_mentions: { parse: [] }, components: [{ type: 1, components: [button(id)] }],
    });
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
    const [, action, id] = /^(przygotowane|zrealizowane):(\d+)$/.exec(body.data?.custom_id ?? "") ?? [];
    if (body.type !== 3 || !id) return reply("Nie znam tej akcji.");

    const user = String(body.user?.id ?? body.member?.user?.id ?? "").replace(/\D/g, "");
    const [member] = await db(`czlonkowie?select=nick&aktywny=is.true&discord_id=eq.${user}`);
    if (!member) return reply("Tylko dla tribu.");

    if (action === "przygotowane") {
      const [current] = await db(`zamowienia?select=nick,status,pozycje,zrealizowal&id=eq.${id}`);
      if (!current) return reply("Tego zamówienia już nie ma w bazie (niezrealizowane znikają po 14 dniach).");
      if (current.status === "zrealizowane") {
        return update(`${body.message.content}\n\n✅ Zrealizowane (${current.zrealizowal})`, []);
      }
      // Kto przygotował, zapisujemy przy pierwszej pozycji. Filtr pilnuje, żeby powiadomienie poszło tylko raz.
      const [first, ...rest] = current.pozycje;
      const [marked] = await db(`zamowienia?id=eq.${id}&status=eq.nowe&pozycje->0->>przygotowal=is.null`, {
        method: "PATCH",
        body: JSON.stringify({ pozycje: [{ ...first, przygotowal: member.nick }, ...rest] }),
      });
      const who = marked ? member.nick : first.przygotowal ?? "ktoś z tribu";
      if (marked) {
        // Discord czeka na odpowiedź tylko 3 s, więc privy idą w tle
        EdgeRuntime.waitUntil(
          notify(id, user, `🛠️ **Zamówienie nr ${id} przygotowane** (${who})\nNick: \`${current.nick}\``).catch(console.error),
        );
      }
      return update(`${body.message.content}\n\n🛠️ Przygotowane (${who})`, [{ type: 1, components: [button(id)] }]);
    }

    let [order] = await db(`zamowienia?id=eq.${id}&status=eq.nowe`, {
      method: "PATCH",
      body: JSON.stringify({ status: "zrealizowane", zrealizowano: new Date().toISOString(), zrealizowal: member.nick }),
    });
    order ??= (await db(`zamowienia?select=zrealizowal&id=eq.${id}`))[0];
    if (!order) return reply("Tego zamówienia już nie ma w bazie (niezrealizowane znikają po 14 dniach).");
    return update(`${body.message.content}\n\n✅ Zrealizowane (${order.zrealizowal})`, []); // przyciski znikają
  } catch (e) {
    console.error(e);
    return json({ error: "błąd" }, 500);
  }
});
