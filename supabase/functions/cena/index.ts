// Cena dino z kalkulatora na mroczne-zakamarki.pl. Przeglądarka nie może go zapytać wprost,
// więc pyta tę funkcję. Odpowiada tylko członkom tribu: token sprawdza baza (RLS tabeli czlonkowie),
// dlatego funkcja jest wdrożona z verify_jwt = false.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const isPoints = (n: unknown, max: number) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  try {
    const member = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/czlonkowie?select=discord_id&limit=1`, {
      headers: { apikey: req.headers.get("apikey") ?? "", Authorization: req.headers.get("Authorization") ?? "" },
    });
    if (!member.ok || (await member.json()).length === 0) return json({ error: "tylko dla tribu" }, 403);

    const { shop, lvl, neutered, traits } = await req.json();
    if (!isPoints(shop, 1e6) || !isPoints(lvl, 1e4) || !Array.isArray(traits) || traits.length > 6 || !traits.every((t) => isPoints(t, 255))) {
      return json({ error: "złe dane" }, 400);
    }
    const dane: Record<string, unknown> = { dino_price_shop: shop, dino_lvl: lvl };
    if (neutered) dane.dino_neutered = "1";
    traits.forEach((t, i) => { if (t) dane[`dino_traits_${i + 1}`] = t; });

    const res = await fetch("https://mroczne-zakamarki.pl/", {
      method: "POST",
      body: new URLSearchParams({ arksa_calc: JSON.stringify(dane) }),
      signal: AbortSignal.timeout(20000),
    });
    const cena = JSON.parse(await res.json());
    const min = parseInt(cena.dino_price_min), sug = parseInt(cena.dino_price_sugested);
    if (!res.ok || !(min > 0) || !(sug > 0)) throw new Error("kalkulator: " + res.status);
    return json({ min, sug });
  } catch (e) {
    console.error(e);
    return json({ error: "kalkulator nie podał ceny" }, 502);
  }
});
