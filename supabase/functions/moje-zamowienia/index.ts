// „Moje zamówienia” w sklepiku. Publiczne (verify_jwt = false): jedyną przepustką jest prywatny kod klienta,
// w bazie leży tylko jego skrót. Nie oddaje numeru zamówienia, nicku, osób z tribu ani ceny minimalnej.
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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "zła metoda" }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 1000) return json({ error: "zły kod" }, 400);
    const { kody } = JSON.parse(raw);
    if (!Array.isArray(kody) || !kody.length || kody.length > 5 || !kody.every((k) => /^[0-9a-f]{32}$/.test(k))) {
      return json({ error: "zły kod" }, 400);
    }
    const hashes = await Promise.all(kody.map(sha));
    const key = env("SUPABASE_SERVICE_ROLE_KEY");
    const res = await fetch(
      `${env("SUPABASE_URL")}/rest/v1/zamowienia?select=status,utworzono,anulowano,pozycje,suma_min,suma_max&kod_skrot=in.(${hashes.join(",")})&order=utworzono.desc&limit=50`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` } },
    );
    if (!res.ok) throw new Error(`baza ${res.status}: ${await res.text()}`);
    const dni = (n: number) => Date.now() - n * 24 * 3600 * 1000;
    const orders = ((await res.json()) as Row[])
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
    return json({ error: "Nie udało się pobrać zamówień. Spróbuj za chwilę." }, 500);
  }
});
