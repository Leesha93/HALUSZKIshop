/*
 * ark_ocr.js - OCR statystyk dinozaurów z screenshotów ARK: Survival Ascended.
 *
 * Wymaga tesseract.js 5.x (global `Tesseract`):
 *   <script src="https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/5.1.1/tesseract.min.js"></script>
 *
 * Użycie:
 *   const res = await ArkOCR.recognize(fileOrBlobOrImgElement);
 *   res.stats.HP -> { wild: 103, mut: 0, tamed: 0 }
 *
 * Obsługiwane układy:
 *   "compact" - panel po najechaniu / podglądzie stworzenia (wartości "103 /0/ 0")
 *   "detail"  - pełny ekran szczegółów stworzenia (wartości "103  0  0" + paski)
 *
 * Wartości w każdej statystyce: wild / mut (zmutowane) / tamed (dodane po oswojeniu).
 * Klucze statystyk zgodne z index.html: HP, STAM, WH, DMG, OX, FOOD (+ SPEED, CRAFT).
 */
(function (root) {
    'use strict';

    // Kolejność wierszy (od góry) w kolumnie lewej / prawej dla każdego układu.
    const LAYOUTS = {
        compact: { left: ['HP', 'STAM', 'OX', 'FOOD'], right: ['WH', 'DMG', 'SPEED', 'CRAFT'] },
        detail:  { left: ['HP', 'STAM', 'WH', 'OX', 'FOOD'], right: ['DMG', 'SPEED', 'CRAFT'] },
    };
    // Statystyki wliczane do poziomu (prędkość i crafting też dają punkty).
    const LEVEL_KEYS = ['HP', 'STAM', 'WH', 'DMG', 'OX', 'FOOD', 'SPEED', 'CRAFT'];

    // ---------------------------------------------------------------- parsowanie

    // ------------------------------------------------------------ geometria

    // Maska "jasny tekst względem lokalnego tła" - odporna na gradienty tła i ramki UI.
    // `h` = wysokość cyfry (px), `rel` = o ile jaśniejszy od tła musi być tekst.
    function localMask(canvas, h, rel) {
        rel = rel || 40;
        const W = canvas.width, H = canvas.height;
        const d = canvas.getContext('2d').getImageData(0, 0, W, H).data;
        const lum = new Float32Array(W * H);
        for (let i = 0, p = 0; i < d.length; i += 4, p++) lum[p] = Math.max(d[i], d[i + 1], d[i + 2]);
        // obraz całkowy do szybkiej średniej lokalnej
        const S = W + 1, I = new Float64Array(S * (H + 1));
        for (let y = 0; y < H; y++) {
            let run = 0;
            for (let x = 0; x < W; x++) { run += lum[y * W + x]; I[(y + 1) * S + x + 1] = I[y * S + x + 1] + run; }
        }
        const r = h ? Math.max(8, Math.round(h * 0.9)) : Math.max(8, Math.round(W / 45));
        // próg jasności zależny od zrzutu, żeby ciemne screeny też się czytały
        const hist = new Uint32Array(256);
        for (let p = 0; p < lum.length; p++) hist[lum[p] | 0]++;
        let top = 255, seen = 0;
        while (top > 0 && (seen += hist[top]) < lum.length * 0.01) top--;
        const floor = Math.min(120, top * 0.5);
        const m = new Uint8Array(W * H);
        for (let y = 0; y < H; y++) {
            const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
            for (let x = 0; x < W; x++) {
                const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
                const avg = (I[y1 * S + x1] - I[y0 * S + x1] - I[y1 * S + x0] + I[y0 * S + x0]) / ((x1 - x0) * (y1 - y0));
                const v = lum[y * W + x];
                m[y * W + x] = v > avg + rel && v > floor ? 1 : 0;
            }
        }
        return { m, W, H };
    }

    // Segmenty pionowe (ciągłe kolumny z tekstem) w pasie [y0,y1] od x0 do x1.
    // `tall` = segment wyższy niż cyfra, czyli ikona / ramka paska.
    function segments(M, x0, x1, y0, y1, h) {
        const out = [];
        let start = -1;
        for (let x = x0; x <= x1; x++) {
            let on = false;
            if (x < x1) for (let y = y0; y <= y1; y++) if (M.m[y * M.W + x]) { on = true; break; }
            if (on && start < 0) start = x;
            if (!on && start >= 0) { out.push(describe(M, start, x - 1, y0, y1, h)); start = -1; }
        }
        return out;
    }

    function describe(M, x0, x1, y0, y1, h) {
        let top = y1, bot = y0;
        for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++) if (M.m[y * M.W + x]) { if (y < top) top = y; if (y > bot) bot = y; break; }
        const height = bot - top + 1;
        return { x0, x1, w: x1 - x0 + 1, top, bot, height, tall: height > h * 1.3 };
    }

    // Wybiera n wierszy leżących na regularnej siatce (stały rozstaw) spośród kandydatów.
    // Wygrywa siatka z największą liczbą trafień, potem z najmniejszym odchyleniem,
    // a przy remisie najwyższa (HP jest zawsze pierwszy).
    function pickRows(ys, n) {
        ys = [...ys].sort((a, b) => a - b).reduce((acc, y) => {
            if (!acc.length || y - acc[acc.length - 1] > 8) acc.push(y);
            return acc;
        }, []);
        let best = null;
        for (let i = 0; i < ys.length; i++) {
            for (let j = i + 1; j < ys.length; j++) {
                const pitch = ys[j] - ys[i];
                if (pitch < 20) continue;
                const rows = [];
                let support = 0, dev = 0;
                for (let k = 0; k < n; k++) {
                    const target = ys[i] + k * pitch;
                    const hit = ys.find(y => Math.abs(y - target) <= pitch * 0.15);
                    if (hit != null) { support++; dev += Math.abs(hit - target); rows.push(hit); }
                    else rows.push(target);
                }
                if (!best || support > best.support || (support === best.support && dev < best.dev - 2)) best = { support, dev, rows };
            }
        }
        return best && best.support >= Math.min(n, 3) ? best.rows : null;
    }

    function median(a) {
        const s = [...a].sort((x, y) => x - y);
        return s.length ? s[Math.floor(s.length / 2)] : 0;
    }

    // Wspólny początek liczb w kolumnie: minimum z największej grupy zbliżonych wartości
    // (wiersze zaczynające się od wąskiej "1" startują wcześniej niż te od "0").
    function columnStart(starts, h) {
        const sorted = [...starts].sort((a, b) => a - b);
        let best = null;
        for (let i = 0; i < sorted.length; i++) {
            const group = sorted.filter(v => v >= sorted[i] && v - sorted[i] <= h * 0.6);
            if (!best || group.length > best.length) best = group;
        }
        return best[0];
    }

    // Początek konkretnego wiersza, gdy leży przed wspólnym początkiem kolumny. Przyjmujemy go tylko,
    // jeśli od niego do kolumny biegną cyfry bez większej przerwy i bez ikony po drodze.
    function rowStart(M, yc, h, own, column) {
        if (own == null || own - 1 >= column || column - own > h * 3.5) return column;
        const y0 = Math.max(0, Math.round(yc - h * 0.95)), y1 = Math.min(M.H - 1, Math.round(yc + h * 0.95));
        let end = null;
        for (const s of segments(M, own - 1, Math.min(M.W, Math.round(column + h * 2)), y0, y1, h)) {
            if (s.tall || (end != null && s.x0 - end > h * 0.9)) return column;
            end = s.x1;
            if (end >= column) break;
        }
        return end != null && end >= column - h * 0.9 ? own - 1 : column;
    }

    // Skanuje wiersz od lewej: pomija ramkę i ikonę (wysokie segmenty), zwraca pierwszą cyfrę.
    function findNumStart(M, yc, h, from, to, afterIcon) {
        const y0 = Math.max(0, Math.round(yc - h * 0.95)), y1 = Math.min(M.H - 1, Math.round(yc + h * 0.95));
        const segs = segments(M, from, to, y0, y1, h);
        // kolumna prawa: za paskiem z tekstem (np. "7702/68429") jest ikona - liczby dopiero za nią
        let minX = from;
        if (afterIcon) for (let i = 0; i < segs.length; i++) {
            if (!segs[i].tall || segs[i].w < h * 0.25) continue;
            let digits = 0;
            for (let j = i + 1; j < segs.length && !segs[j].tall; j++) if (segs[j].height >= h * 0.6) digits++;
            if (digits >= 3) minX = Math.max(minX, segs[i].x1 + 1);   // ramka panelu nie ma cyfr za sobą
        }
        for (const s of segs) {
            if (s.x0 < minX) continue;
            if (s.w < h * 0.15 && s.height < h * 0.5) continue;   // pyłek / krawędź ramki
            if (s.tall) continue;                                  // ikona albo ramka paska
            if (s.height < h * 0.5) continue;                      // fragment ikony
            return s.x0;
        }
        return null;
    }

    // Slash "/" w układzie kompaktowym: ukośna kreska, tusz biegnie z prawej-góry w lewy-dół
    // (silna ujemna korelacja x~y). Cyfry, w tym "7", nie mają tak jednoznacznego nachylenia.
    function isSlash(M, s, h) {
        if (s.w < h * 0.35 || s.height < h * 0.7) return false;
        let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
        for (let y = s.top; y <= s.bot; y++)
            for (let x = s.x0; x <= s.x1; x++) if (M.m[y * M.W + x]) { n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; }
        if (n < 8) return false;
        const cov = sxy / n - (sx / n) * (sy / n);
        const vx = sxx / n - (sx / n) ** 2, vy = syy / n - (sy / n) ** 2;
        return vx > 0 && vy > 0 && cov / Math.sqrt(vx * vy) < -0.8;
    }

    // Dzieli wiersz na liczby: segmenty bez ikon i slashy, łączone gdy przerwa <= 0.5h.
    // Grupa kończy się na ikonie albo na bardzo dużej przerwie. Zwraca maks. 3 liczby.
    function cellClusters(M, yc, h, xStart, xEnd) {
        const y0 = Math.max(0, Math.round(yc - h * 0.95)), y1 = Math.min(M.H - 1, Math.round(yc + h * 0.95));
        const segs = segments(M, xStart, xEnd, y0, y1, h);
        const clusters = [];
        let prevEnd = null;
        for (const s of segs) {
            if (s.tall) { if (clusters.length) break; else continue; }
            if (isSlash(M, s, h)) { prevEnd = prevEnd == null ? s.x1 : Math.max(prevEnd, s.x1); if (!clusters.length) continue; clusters[clusters.length - 1].slashAfter = true; continue; }
            const last = clusters[clusters.length - 1];
            if (last && !last.slashAfter && s.x0 - last.x1 <= h * 0.5) {
                last.x1 = s.x1; last.top = Math.min(last.top, s.top); last.bot = Math.max(last.bot, s.bot);
                last.glyphs.push(s);
            } else {
                if (last && s.x0 - last.x1 > h * 4) break;
                if (clusters.length === 3) break;
                clusters.push({ x0: s.x0, x1: s.x1, top: s.top, bot: s.bot, glyphs: [s] });
            }
        }
        // "143 255" stoi tak blisko, że się skleja. Liczba ma najwyżej 3 cyfry, więc dłuższą
        // dzielimy w największej przerwie.
        const out = [];
        for (const c of clusters) {
            if (c.glyphs.length <= 3) { out.push(c); continue; }
            let cut = 1, gap = -1;
            for (let i = 1; i < c.glyphs.length; i++) {
                const d = c.glyphs[i].x0 - c.glyphs[i - 1].x1;
                if (d > gap && i <= 3 && c.glyphs.length - i <= 3) { gap = d; cut = i; }
            }
            for (const glyphs of [c.glyphs.slice(0, cut), c.glyphs.slice(cut)])
                out.push({ x0: glyphs[0].x0, x1: glyphs[glyphs.length - 1].x1, top: Math.min(...glyphs.map(g => g.top)), bot: Math.max(...glyphs.map(g => g.bot)), glyphs });
        }
        return out.slice(0, 3);
    }

    // ------------------------------------------------------------ klasyfikator cyfr
    // Tesseract jest niestabilny na czcionce ARK ("112" -> "2 6"), więc cyfry rozpoznajemy
    // dopasowaniem znormalizowanych kształtów do wzorców (ark_digits.js: ARK_DIGIT_TEMPLATES).

    const GW = 10, GH = 16;

    // Wektor kształtu glifu: gęstość tuszu w siatce GWxGH + proporcje.
    function glyphVec(M, x0, x1, top, bot) {
        const w = x1 - x0 + 1, h = bot - top + 1, v = new Array(GW * GH).fill(0);
        for (let gy = 0; gy < GH; gy++)
            for (let gx = 0; gx < GW; gx++) {
                const ya = top + (gy * h) / GH, yb = top + ((gy + 1) * h) / GH;
                const xa = x0 + (gx * w) / GW, xb = x0 + ((gx + 1) * w) / GW;
                let ink = 0, n = 0;
                for (let y = Math.floor(ya); y < Math.max(Math.floor(ya) + 1, Math.ceil(yb)); y++)
                    for (let x = Math.floor(xa); x < Math.max(Math.floor(xa) + 1, Math.ceil(xb)); x++) { ink += M.m[y * M.W + x]; n++; }
                v[gy * GW + gx] = ink / n;
            }
        return { v, aspect: w / h };
    }

    // Tnie sklejone cyfry (np. "00" bez przerwy) w miejscach najmniejszej ilości tuszu.
    function splitGlyph(M, g, top, bot) {
        const h = bot - top + 1, n = Math.max(1, Math.round(g.w / (h * 0.8)));
        if (n === 1 || g.w < h * 1.25) return [g];
        const cuts = [g.x0];
        for (let i = 1; i < n; i++) {
            const mid = g.x0 + (g.w * i) / n, r = Math.max(1, Math.round(h * 0.2));
            let bx = Math.round(mid), bv = Infinity;
            for (let x = Math.round(mid) - r; x <= Math.round(mid) + r; x++) {
                let ink = 0;
                for (let y = top; y <= bot; y++) ink += M.m[y * M.W + x];
                if (ink < bv) { bv = ink; bx = x; }
            }
            cuts.push(bx);
        }
        cuts.push(g.x1 + 1);
        const out = [];
        for (let i = 0; i < n; i++) out.push({ x0: cuts[i], x1: cuts[i + 1] - (i < n - 1 ? 1 : 1), w: cuts[i + 1] - cuts[i] });
        return out.filter(o => o.w > 1);
    }

    function classify(vec, templates) {
        let best = null, second = Infinity;
        for (const t of templates) {
            let d = 0;
            for (let i = 0; i < vec.v.length; i++) { const e = vec.v[i] - t.v[i]; d += e * e; }
            d += 6 * (vec.aspect - t.aspect) ** 2;
            if (!best || d < best.d) { if (best && best.ch !== t.ch) second = Math.min(second, best.d); best = { ch: t.ch, d }; }
            else if (t.ch !== best.ch && d < second) second = d;
        }
        return best ? { ch: best.ch, d: best.d, margin: second - best.d } : null;
    }

    // Czyta jedną liczbę ze składowych klastra. Zwraca {text, dist}.
    function readCluster(M, cluster, templates) {
        let text = '', worst = 0;
        for (const g of cluster.glyphs) {
            for (const part of splitGlyph(M, g, cluster.top, cluster.bot)) {
                const c = classify(glyphVec(M, part.x0, part.x1, cluster.top, cluster.bot), templates);
                if (!c) continue;
                text += c.ch; worst = Math.max(worst, c.d);
            }
        }
        return { text, dist: worst };
    }

    // ------------------------------------------------------------ nagłówek i nazwa

    function parseHeader(text) {
        const info = { name: null, sex: null, level: null, mutationsMat: null, mutationsPat: null };
        let m = text.match(/\b(female|male)\s+(.+?)\s*[-–—]\s*(?:lvl|level)\s*[:.]?\s*(\d+)/i);
        if (m) {
            info.sex = m[1].toLowerCase();
            info.name = titleCase(m[2]);
            info.level = parseInt(m[3], 10);
            // gatunek z nawiasu: nazwa przed "LVL" może być nadana przez gracza
            const after = text.slice(m.index + m[0].length).split('\n')[0].replace(/[^A-Za-z0-9$ -]+/g, ' ').trim();
            if (after) info.species = after;
        } else {
            m = text.match(/(?:level|lvl)\s*[:.]?\s*(\d{1,4})/i) || text.match(/(\d{1,4})\s*lvl/i);
            if (m) info.level = parseInt(m[1], 10);
        }
        m = text.match(/(\d+)\s*mutations?\s*\(\s*mat/i);
        if (m) info.mutationsMat = parseInt(m[1], 10);
        m = text.match(/(\d+)\s*mutations?\s*\(\s*pat/i);
        if (m) info.mutationsPat = parseInt(m[1], 10);
        return info;
    }

    function titleCase(s) {
        return s.toLowerCase().replace(/(^|[\s-])([a-ząćęłńóśźż])/g, (_, a, b) => a + b.toUpperCase());
    }

    // Nazwa z panelu kompaktowego ("Tek Giganotosaurus" + "Level: 700"): linia najlepiej
    // pasująca do rejestru; bez rejestru - pierwsza linia wyglądająca jak nazwa.
    function parseCompactName(lines, registry) {
        const cands = lines.map(l => l.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '')).filter(t => /^[A-Za-z][A-Za-z' .-]{3,}$/.test(t) && !/level|lvl/i.test(t));
        let best = null;
        for (const t of cands) {
            const m = matchRegistry(t, registry);
            if (m.matched && (!best || m.score > best.score)) best = { text: t, score: m.score };
        }
        return best ? best.text : null;
    }

    // Dopasowanie nazwy do rejestru z ark_data.js (jeśli załadowany) - odporne na literówki OCR.
    // Rejestr trzyma nazwę bazową + warianty ("TEK", "R"), więc "Tek Giganotosaurus" =>
    // name "GIGANOTOSAURUS", variant "TEK".
    function matchRegistry(name, registry) {
        if (!name || !registry) return { name, variant: null, matched: false, score: 0 };
        const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
        let best = null;
        const words = name.trim().split(/[\s–—-]+/);
        const candidates = [{ text: name, variant: null }];
        if (words.length > 1) {
            candidates.push({ text: words.slice(1).join(' '), variant: words[0] });
            candidates.push({ text: words.slice(0, -1).join(' '), variant: words[words.length - 1] });
        }
        // "S-" bywa czytane jako "5-" albo "$-"
        for (const c of candidates) if (c.variant && /^[il]?[s5$8]$/i.test(c.variant)) c.variant = 'S';
        // zgubiony myślnik: "SRHYNIOGNATHA"
        if (/^[s5$8]/i.test(name.trim())) candidates.push({ text: name.trim().slice(1), variant: 'S' });
        for (const c of candidates) {
            for (const k of Object.keys(registry)) {
                const sc = similarity(norm(c.text), norm(k));
                const vkeys = Object.keys((registry[k] && registry[k].variants) || {});
                const variant = c.variant && vkeys.find(v => norm(v) === norm(c.variant));
                if (c.variant && !variant) continue;
                if (!best || sc > best.score) best = { name: k, variant: variant || null, score: sc };
            }
        }
        return best && best.score >= 0.8 ? { ...best, matched: true } : { name, variant: null, matched: false, score: best ? best.score : 0 };
    }

    function similarity(a, b) {
        if (a === b) return 1;
        if (!a.length || !b.length) return 0;
        const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
        for (let j = 1; j <= b.length; j++) dp[0][j] = j;
        for (let i = 1; i <= a.length; i++)
            for (let j = 1; j <= b.length; j++)
                dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        return 1 - dp[a.length][b.length] / Math.max(a.length, b.length);
    }

    // Tytuł panelu kompaktowego: wycinamy pas nad napisem "Level:", usuwamy linie ramki
    // (wiersze prawie w całości z tuszu) i czytamy osobno jako jedną linię.
    function renderTitle(M, levelY, levelH) {
        const y0 = Math.max(0, Math.round(levelY - levelH * 3.4)), y1 = Math.max(y0 + 1, Math.round(levelY - levelH * 0.9));
        const x0 = Math.round(M.W * 0.04), x1 = Math.round(M.W * 0.96);
        const rows = [];
        for (let y = y0; y <= y1; y++) {
            let n = 0;
            for (let x = x0; x <= x1; x++) n += M.m[y * M.W + x];
            if (n > 0 && n < (x1 - x0) * 0.5) rows.push(y);
        }
        if (rows.length < 6) return null;
        const top = rows[0], bot = rows[rows.length - 1];
        let l = x1, r = x0;
        for (const y of rows) for (let x = x0; x <= x1; x++) if (M.m[y * M.W + x]) { if (x < l) l = x; if (x > r) r = x; }
        const pad = 12, w = r - l + 1, h = bot - top + 1, k = Math.max(1, 70 / h);
        const small = document.createElement('canvas');
        small.width = w + pad * 2; small.height = h + pad * 2;
        const sctx = small.getContext('2d');
        const im = sctx.createImageData(small.width, small.height);
        for (let i = 0; i < im.data.length; i += 4) { im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = 255; }
        for (const y of rows)
            for (let x = l; x <= r; x++) if (M.m[y * M.W + x]) {
                const o = ((y - top + pad) * small.width + x - l + pad) * 4;
                im.data[o] = im.data[o + 1] = im.data[o + 2] = 0;
            }
        sctx.putImageData(im, 0, 0);
        const big = document.createElement('canvas');
        big.width = Math.round(small.width * k); big.height = Math.round(small.height * k);
        const bctx = big.getContext('2d');
        bctx.imageSmoothingQuality = 'high';
        bctx.drawImage(small, 0, 0, big.width, big.height);
        return big;
    }

    // ------------------------------------------------------------ Tesseract

    async function toCanvas(src) {
        if (src instanceof HTMLCanvasElement) return src;
        let bmp;
        if (src instanceof Blob) bmp = await createImageBitmap(src);
        else if (typeof src === 'string') {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = src; });
            bmp = await createImageBitmap(img);
        } else bmp = await createImageBitmap(src);
        const c = document.createElement('canvas');
        c.width = bmp.width; c.height = bmp.height;
        c.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0);
        if (bmp && typeof bmp.close === 'function') bmp.close();
        return c;
    }

    // Wariant pod ogólny OCR (etap 1): powiększony, odwrócony, w skali szarości.
    function stage1Canvas(canvas, soft) {
        const scale = canvas.width > 1920 ? (1920 / canvas.width) : Math.max(1, Math.min(3, 1600 / canvas.width));
        const c = document.createElement('canvas');
        c.width = Math.round(canvas.width * scale); c.height = Math.round(canvas.height * scale);
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(canvas, 0, 0, c.width, c.height);
        const im = ctx.getImageData(0, 0, c.width, c.height), d = im.data;
        for (let i = 0; i < d.length; i += 4) {
            let g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            g = soft ? 255 - Math.min(255, Math.max(0, (g - 90) * 2)) : 255 - g;
            d[i] = d[i + 1] = d[i + 2] = g;
        }
        ctx.putImageData(im, 0, 0);
        return { canvas: c, scale };
    }

    const workers = {};
    function getWorker(kind) {
        if (!workers[kind]) {
            workers[kind] = (async () => {
                try {
                    const w = await Tesseract.createWorker('eng');
                    await w.setParameters(kind === 'line' ? { tessedit_pageseg_mode: '7' } : { tessedit_pageseg_mode: '11', preserve_interword_spaces: '1' });
                    return w;
                } catch (err) {
                    delete workers[kind];
                    throw err;
                }
            })();
        }
        return workers[kind];
    }

    // Czyta statystyki z wierszy o podanych środkach Y. Zwraca {stats, warnings, cells}.
    async function readStats(M, layout, rowsY, h, templates) {
        const map = LAYOUTS[layout];
        const W = M.W, warnings = [], stats = {}, cells = [];
        const groups = [
            { keys: map.left, from: Math.round(W * 0.03), to: Math.round(W * 0.5), afterIcon: false },
            { keys: map.right, from: Math.round(W * 0.5), to: W - 1, afterIcon: true },
        ];
        for (const g of groups) {
            // początek liczb jest wspólny dla całej kolumny - głosowanie medianą po wierszach
            const own = g.keys.map((_, i) => rowsY[i] == null ? null : findNumStart(M, rowsY[i], h, g.from, g.to, g.afterIcon));
            const starts = own.filter(v => v != null);
            if (!starts.length) { warnings.push('Nie znaleziono kolumny liczb'); continue; }
            const xStart = columnStart(starts, h) - 1;
            for (let i = 0; i < g.keys.length; i++) {
                const key = g.keys[i];
                const yc = rowsY[i];
                if (yc == null) continue;
                // w panelu kompaktowym liczby są wyśrodkowane, więc szerszy wiersz ("138 /255/ 0")
                // zaczyna się wcześniej niż reszta kolumny - inaczej ginie pierwsza cyfra
                const start = layout === 'compact' ? rowStart(M, yc, h, own[i], xStart) : xStart;
                const clusters = cellClusters(M, yc, h, start, g.to);
                const reads = clusters.map(c => readCluster(M, c, templates));
                cells.push({ key, raw: reads.map(r => r.text).join(' '), dist: Math.max(0, ...reads.map(r => r.dist)) });
                const nums = reads.filter(r => r.text).map(r => parseInt(r.text, 10));
                if (nums.length >= 3) stats[key] = { wild: nums[0], mut: nums[1], tamed: nums[2] };
                else warnings.push(`Brak odczytu: ${key}`);
            }
        }
        return { stats, warnings, cells };
    }

    function detectLayout(text) {
        return /mutations|\b(fe)?male\b[\s\S]{0,60}\b(lvl|level)\b/i.test(text) ? 'detail' : 'compact';
    }

    // Płeć w układzie kompaktowym: kolorowy róg portretu (niebieski = samiec, różowy = samica).
    function cornerSex(canvas, left, right, y0, y1, h) {
        const x0 = Math.max(0, Math.round(left)), w = Math.round(Math.min(canvas.width, right)) - x0;
        y0 = Math.max(0, Math.round(y0)); y1 = Math.min(canvas.height, Math.round(y1));
        if (w < 5 || y1 - y0 < 5) return null;
        const d = canvas.getContext('2d').getImageData(x0, y0, w, y1 - y0).data;
        let blue = 0, pink = 0;
        for (let i = 0; i < d.length; i += 4) {
            const r = d[i], g = d[i + 1], b = d[i + 2], max = Math.max(r, g, b), min = Math.min(r, g, b);
            if (max < 90 || max - min < max * 0.6) { if (!(r > 150 && b > 120 && g < r * 0.7)) continue; }
            if (b >= g && b > r * 1.8 && g > b * 0.5) blue++;
            else if (r > g * 1.4 && b > g * 1.2 && b > r * 0.5) pink++;
        }
        const need = h * h * 0.5;
        if (blue > need && blue > pink * 3) return 'male';
        if (pink > need && pink > blue * 3) return 'female';
        return null;
    }

    function scaled(canvas, k) {
        const c = document.createElement('canvas');
        c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k);
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(canvas, 0, 0, c.width, c.height);
        return c;
    }

    const points = s => s.wild + s.mut + s.tamed;
    const levelOf = stats => LEVEL_KEYS.reduce((a, k) => a + (stats[k] ? points(stats[k]) : 0), 1);

    // Prędkość i crafting prawie zawsze mają 0, więc inna wartość to zwykle błąd odczytu
    const odd = stats => ['SPEED', 'CRAFT'].filter(k => stats[k] && points(stats[k]) > 0);

    // Składa jeden wynik z wielu odczytów tej samej tabeli: w każdej komórce wygrywa wartość
    // czytana najczęściej, a gdy suma nie zgadza się z poziomem, szukamy najbliższej
    // kombinacji pozostałych odczytów, która się zgadza.
    function combine(reads, level) {
        const votes = {};
        for (const r of reads) for (const k of LEVEL_KEYS) {
            if (!r[k]) continue;
            const id = `${r[k].wild}/${r[k].mut}/${r[k].tamed}`;
            votes[k] = votes[k] || {};
            (votes[k][id] = votes[k][id] || { n: odd({ [k]: r[k] }).length ? -2 : 0, v: r[k] }).n++;
        }
        const keys = Object.keys(votes), stats = {}, unsure = [];
        const opts = keys.map(k => Object.values(votes[k]).sort((a, b) => b.n - a.n).slice(0, 4));
        keys.forEach((k, i) => { stats[k] = opts[i][0].v; });
        if (level == null) return { stats, unsure };
        if (levelOf(stats) !== level && keys.length === LEVEL_KEYS.length) {
            let best = null;
            const walk = (i, sum, cost, pick) => {
                if (best && cost >= best.cost) return;
                if (i === keys.length) { if (sum === level) best = { cost, pick: [...pick] }; return; }
                for (const o of opts[i]) { pick.push(o.v); walk(i + 1, sum + points(o.v), cost + opts[i][0].n - o.n + (o === opts[i][0] ? 0 : 1), pick); pick.pop(); }
            };
            walk(0, 1, 0, []);
            if (best) keys.forEach((k, i) => { if (stats[k] !== best.pick[i]) unsure.push(k); stats[k] = best.pick[i]; });
        }
        unsure.push(...odd(stats));
        // brakuje dokładnie jednej statystyki: wynika z poziomu
        const missing = LEVEL_KEYS.filter(k => !stats[k]);
        const rest = level - levelOf(stats);
        if (missing.length === 1 && rest >= 0 && rest < 256 && (rest === 0 || !['SPEED', 'CRAFT'].includes(missing[0]))) {
            stats[missing[0]] = { wild: rest, mut: 0, tamed: 0 };
            unsure.push(missing[0]);
        }
        return { stats, unsure };
    }

    // Ogólny OCR całego zrzutu: układ, nagłówek i położenie wierszy.
    async function scan(base, variant) {
        const { canvas, scale } = stage1Canvas(base, variant === 'soft');
        const { data } = await (await getWorker('sparse')).recognize(canvas);
        const words = (data.words || []).map(w => ({
            text: w.text, x0: w.bbox.x0 / scale, x1: w.bbox.x1 / scale,
            y: (w.bbox.y0 + w.bbox.y1) / 2 / scale, h: (w.bbox.y1 - w.bbox.y0) / scale,
        }));
        return { text: data.text, lines: (data.lines || []).map(l => l.text), words, layout: detectLayout(data.text), header: parseHeader(data.text) };
    }

    // Gdy panel zajmuje tylko część zrzutu, wycinamy go na podstawie nagłówka.
    function cropToPanel(base, sc) {
        const head = sc.layout === 'detail' ? sc.words.find(w => /^(fe)?male$/i.test(w.text)) : sc.words.find(w => /^level/i.test(w.text));
        if (!head) return null;
        const w = head.h * (sc.layout === 'detail' ? 48 : 28);
        if (w * 1.5 > base.width) return null;
        const x0 = Math.max(0, sc.layout === 'detail' ? head.x0 - w * 0.06 : head.x0 - w * 0.5);
        const y0 = Math.max(0, head.y - w * (sc.layout === 'detail' ? 0.1 : 0.3));
        const c = document.createElement('canvas');
        c.width = Math.round(Math.min(base.width - x0, w * 1.12)); c.height = Math.round(Math.min(base.height - y0, w * 1.9));
        c.getContext('2d', { willReadFrequently: true }).drawImage(base, -Math.round(x0), -Math.round(y0));
        return c;
    }

    function statRows(base, sc) {
        const toks = sc.words.filter(w => /\d/.test(w.text) && w.x0 < base.width * 0.5);
        const rows = pickRows(toks.map(t => t.y), LAYOUTS[sc.layout].left.length);
        return rows && { rows, h: Math.max(6, median(toks.map(t => t.h)) * 0.9) };
    }

    // Czyta tabelę w kilku powiększeniach i progach jasności. Kończy, gdy suma zgadza się z poziomem.
    async function readTable(base, sc, grid, templates, level) {
        const pitch = (grid.rows[grid.rows.length - 1] - grid.rows[0]) / (grid.rows.length - 1);
        const byShift = new Map([[0, []], [-1, []], [1, []], [2, []]]);
        for (const target of [24, 34, 18]) {
            const k = Math.max(1, Math.min(5, target / grid.h));
            const big = scaled(base, k), h = grid.h * k;
            for (const rel of [40, 60, 26]) {
                const M = localMask(big, h, rel);
                // siatka wierszy bywa przesunięta o jeden (brak tokenu HP albo złapany wiersz XP)
                for (const [shift, reads] of byShift) {
                    const { stats } = await readStats(M, sc.layout, grid.rows.map(y => (y + shift * pitch) * k), h, templates);
                    if (level != null && Object.keys(stats).length === LEVEL_KEYS.length && levelOf(stats) === level && !odd(stats).length)
                        return { stats, unsure: [], shift, pitch };
                    reads.push(stats);
                }
            }
        }
        let best = null;
        for (const [shift, reads] of byShift) {
            const r = combine(reads, level);
            const ok = level != null && levelOf(r.stats) === level && !odd(r.stats).length;
            const filled = reads.reduce((a, x) => a + Object.keys(x).length, 0);
            if (!best || ok > best.ok || (ok === best.ok && filled > best.filled)) best = { ...r, ok, filled, shift, pitch };
        }
        return best;
    }

    async function analyse(base, variant, registry, templates, allowCrop) {
        const sc = await scan(base, variant);
        if (allowCrop) {
            const crop = cropToPanel(base, sc);
            if (crop) {
                const res = await analyse(crop, variant, registry, templates, false);
                if (Object.keys(res.stats).length) return res;
            }
        }
        const { header, layout } = sc, warnings = [];
        const grid = statRows(base, sc);
        let stats = {}, unsure = [];
        if (!grid) warnings.push('Nie znaleziono wierszy ze statystykami');
        else {
            const t = await readTable(base, sc, grid, templates, header.level);
            stats = t.stats; unsure = t.unsure;
            if (layout === 'compact' && !header.sex) {
                const first = grid.rows[0] + t.shift * t.pitch, lv = sc.words.find(w => /^level/i.test(w.text));
                const mid = lv ? (lv.x0 + lv.x1) / 2 + lv.h : base.width / 2;
                header.sex = cornerSex(base, mid - t.pitch * 6, mid - t.pitch * 1.5, lv ? lv.y : first - t.pitch * 8, first - t.pitch * 1.7, grid.h);
            }
        }

        let titleRead = true;
        if (layout === 'compact') {
            // kandydaci: tytuł (osobny odczyt), linie z etapu 1, na końcu nazwa z nawiasu na dole panelu
            const cands = [];
            const lv = sc.words.find(w => /^level/i.test(w.text));
            if (lv) {
                const t = renderTitle(localMask(base), lv.y, lv.h);
                if (t) cands.push((await (await getWorker('line')).recognize(t)).data.text.trim());
            }
            cands.push(...sc.lines);
            header.name = parseCompactName(cands, registry);
            if (!header.name) {
                // ta nazwa nie zawiera wariantu (S, X, R...), więc trzeba go sprawdzić
                titleRead = false;
                for (const m of sc.text.matchAll(/\(([A-Za-z' -]{4,})\)/g)) if (matchRegistry(m[1], registry).matched) header.name = m[1];
            }
        }
        let reg = matchRegistry(header.name, registry);
        if (header.species) {
            const sp = matchRegistry(header.species, registry);
            if (sp.matched && !(reg.matched && reg.name === sp.name && reg.variant && !sp.variant)) reg = sp;
        }

        let levelCheck = null;
        if (header.level != null && Object.keys(stats).length) {
            const sum = levelOf(stats);
            levelCheck = { expected: header.level, computed: sum, ok: sum === header.level };
            if (!levelCheck.ok) warnings.push(`Suma poziomów (${sum}) != poziom stworzenia (${header.level})`);
        }
        const missing = LEVEL_KEYS.filter(k => !stats[k]);
        return {
            layout, name: reg.name, variant: reg.variant, nameMatched: reg.matched, titleRead, sex: header.sex, level: header.level,
            mutationsMat: header.mutationsMat, mutationsPat: header.mutationsPat,
            stats, unsure: [...new Set([...unsure, ...missing])], levelCheck, warnings, rawText: sc.text, pass: variant,
        };
    }

    // Im wyższy wynik, tym lepszy odczyt (wybór najlepszego z kilku przebiegów).
    function score(r) {
        let s = Object.keys(r.stats).length * 2 - r.unsure.length;
        if (r.levelCheck && r.levelCheck.ok) s += 100;
        if (r.level != null) s += 2;
        if (r.nameMatched) s += 2;
        if (r.titleRead) s += 1;
        return s;
    }

    /**
     * @param src  File | Blob | <img> | <canvas> | URL
     * @param opts { registry: DINO_REGISTRY, onProgress(pass, total) }
     * Wynik: m.in. stats, levelCheck, unsure (statystyki do sprawdzenia), titleRead.
     */
    async function recognize(src, opts) {
        opts = opts || {};
        const registry = opts.registry || (typeof DINO_REGISTRY !== 'undefined' ? DINO_REGISTRY : null);
        const base = await toCanvas(src);
        const templates = opts.templates || (typeof ARK_DIGIT_TEMPLATES !== 'undefined' ? ARK_DIGIT_TEMPLATES : []);
        if (!templates.length) throw new Error('Brak wzorców cyfr (ark_digits.js)');
        const passes = ['plain', 'soft'];
        let best = null;
        for (let i = 0; i < passes.length; i++) {
            if (opts.onProgress) opts.onProgress(i + 1, passes.length);
            const res = await analyse(base, passes[i], registry, templates, true);
            if (!best || score(res) > score(best)) best = { ...res, sex: res.sex || (best && best.sex) };
            else best.sex = best.sex || res.sex;
            if (res.levelCheck && res.levelCheck.ok && res.nameMatched && res.titleRead && !res.unsure.length) break;
        }
        return best;
    }

    async function terminate() {
        for (const k of Object.keys(workers)) { const w = await workers[k]; await w.terminate(); delete workers[k]; }
    }
    // Płaski wiersz zgodny z kolumnami CSV z index.html ("mut HP", "LVL" itd.).
    function toRow(r) {
        const row = { DINEK: r.name || '', VARIANT: r.variant || '', LVL: r.level != null ? String(r.level) : '' };
        for (const k of ['HP', 'STAM', 'WH', 'DMG', 'OX', 'FOOD']) {
            const s = r.stats[k];
            row[k] = s ? String(s.wild) : '';
            row['mut ' + k] = s && s.mut ? String(s.mut) : '';
        }
        return row;
    }

    root.ArkOCR = { recognize, terminate, toRow, LAYOUTS, _dbg: { localMask, segments, findNumStart, pickRows, cellClusters, glyphVec, splitGlyph, classify, readCluster, getWorker, isSlash, median, renderTitle } };
    if (typeof module !== 'undefined') module.exports = root.ArkOCR;
})(typeof window !== 'undefined' ? window : globalThis);
