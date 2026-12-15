// Descarga la lista de precios pública de Card Kingdom y la parte en 256
// archivos chicos por los dos primeros caracteres del ID de Scryfall.
// La app lee solo el archivo de la carta que necesita.
// Uso: node scripts/build-prices.mjs [salida] [archivo-local.json]
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const out = resolve(process.argv[2] || 'prices');
const local = process.argv[3];
const URL_CK = 'https://api.cardkingdom.com/api/v2/pricelist';

const text = local
  ? await readFile(local, 'utf8')
  : await (async () => {
      const r = await fetch(URL_CK, { headers: { 'User-Agent': 'binder-prices/0.1' } });
      if (!r.ok) throw new Error('Card Kingdom respondió ' + r.status);
      return r.text();
    })();

const { meta, data } = JSON.parse(text);
const num = v => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : null; };
const shards = {};
let count = 0;

for (const it of data) {
  const id = String(it.scryfall_id || '').trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) continue;
  const foil = it.is_foil === 'true' || it.is_foil === true;
  const cv = it.condition_values || {};
  const price = num(cv.nm_price) ?? num(it.price_retail);
  if (price == null) continue;
  const key = id.slice(0, 2).toLowerCase();
  const shard = (shards[key] ||= {});
  const rec = (shard[id] ||= {});
  const slot = foil ? 'f' : 'n';
  // Si hay varias variantes para el mismo ID, queda la más barata.
  if (!rec[slot] || price < rec[slot][0]) {
    rec[slot] = [price, it.qty_retail ?? 0, it.url || ''];
    count++;
  }
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const [k, v] of Object.entries(shards)) await writeFile(join(out, k + '.json'), JSON.stringify(v));
await writeFile(join(out, 'meta.json'), JSON.stringify({
  updated: meta?.created_at || null,
  base: meta?.base_url || 'https://www.cardkingdom.com/',
  cards: count
}));
console.log(`Precios: ${count} entradas en ${Object.keys(shards).length} archivos → ${out}`);
