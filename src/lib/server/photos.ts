/**
 * Real player photos from Wikidata / Wikimedia Commons (free licences, the
 * same source the original fetch_player_photos.py used). A player is matched
 * by name search, then disambiguated by "is a footballer" and birth year vs.
 * the age ESPN reports, so namesakes don't get the wrong face.
 */

const WD = "https://www.wikidata.org/w/api.php";
const UA = { "User-Agent": "calcetto/2.0 (private fantasy league; photo lookup)" };
const FOOTBALLER = "Q937857";

async function wd<T>(params: Record<string, string>): Promise<T> {
  const url = `${WD}?${new URLSearchParams({ format: "json", origin: "*", ...params })}`;
  for (let i = 0; i < 4; i++) {
    const res = await fetch(url, { headers: UA, cache: "no-store" });
    if (res.ok) return res.json() as Promise<T>;
    if (res.status === 429 || res.status >= 500) {
      const ra = Number(res.headers.get("retry-after")) || 5 * (i + 1);
      await new Promise((r) => setTimeout(r, ra * 1000));
      continue;
    }
    throw new Error(`wikidata ${res.status}`);
  }
  throw new Error("wikidata rate-limited");
}

type Claim = { mainsnak: { datavalue?: { value: unknown } } };
type Entity = { id: string; claims?: Record<string, Claim[]> };

export function commonsUrl(file: string, width = 400) {
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replaceAll(" ", "_"))}?width=${width}`;
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export async function findPhoto(p: { name: string; age: number | null }, now = new Date()): Promise<{ url: string; credit: string } | null> {
  const search = await wd<{ search?: { id: string; label?: string }[] }>({
    action: "wbsearchentities", search: p.name, language: "es", uselang: "es", type: "item", limit: "7",
  });
  const ids = (search.search ?? []).map((s) => s.id);
  if (!ids.length) return null;
  const ents = await wd<{ entities: Record<string, Entity> }>({ action: "wbgetentities", ids: ids.join("|"), props: "claims" });
  const birthYear = p.age != null ? now.getFullYear() - p.age : null;
  for (const id of ids) {
    const e = ents.entities[id];
    const occ = (e?.claims?.P106 ?? []).map((c) => (c.mainsnak.datavalue?.value as { id?: string })?.id);
    if (!occ.includes(FOOTBALLER)) continue;
    const dob = (e.claims?.P569?.[0]?.mainsnak.datavalue?.value as { time?: string })?.time;
    if (birthYear && dob) {
      const y = Number(dob.slice(1, 5));
      if (Math.abs(y - birthYear) > 1) continue;
    }
    const img = e.claims?.P18?.[0]?.mainsnak.datavalue?.value as string | undefined;
    if (!img) return null; // right person, no photo — don't guess another one
    return { url: commonsUrl(img), credit: `Wikimedia Commons: ${img}` };
  }
  // Fall back to an exact-label match without the age check (age missing / off).
  return null;
}

export { fold };

/**
 * Batch lookup: one SPARQL query for many names (labels or aliases in es/en),
 * keeping only footballers with a photo, disambiguated by birth year.
 * Returns player id -> photo. Players not found here can go through findPhoto().
 */
export async function findPhotosBatch(
  list: { id: string; name: string; age: number | null }[],
  now = new Date(),
): Promise<Map<string, { url: string; credit: string }>> {
  const out = new Map<string, { url: string; credit: string }>();
  const esc = (s: string) => s.replaceAll("\\", "").replaceAll('"', "");
  const values = list.flatMap((p) => [`"${esc(p.name)}"@es`, `"${esc(p.name)}"@en`]).join(" ");
  const query = `SELECT ?name ?img ?dob WHERE {
    VALUES ?name { ${values} }
    { ?p rdfs:label ?name } UNION { ?p skos:altLabel ?name }
    ?p wdt:P106 wd:${FOOTBALLER}; wdt:P18 ?img.
    OPTIONAL { ?p wdt:P569 ?dob }
  }`;
  let res: Response | null = null;
  for (let i = 0; i < 4; i++) {
    res = await fetch("https://query.wikidata.org/sparql", {
      method: "POST",
      headers: { ...UA, Accept: "application/sparql-results+json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ query }),
      cache: "no-store",
    });
    if (res.ok) break;
    await new Promise((r) => setTimeout(r, (Number(res!.headers.get("retry-after")) || 5 * (i + 1)) * 1000));
  }
  if (!res?.ok) return out;
  type B = { name: { value: string }; img: { value: string }; dob?: { value: string } };
  const rows = ((await res.json()) as { results: { bindings: B[] } }).results.bindings;
  const byName = new Map<string, B[]>();
  for (const r of rows) {
    const k = fold(r.name.value);
    byName.set(k, [...(byName.get(k) ?? []), r]);
  }
  for (const p of list) {
    const cands = byName.get(fold(p.name)) ?? [];
    const by = p.age != null ? now.getFullYear() - p.age : null;
    const ok = cands.filter((c) => !by || !c.dob || Math.abs(new Date(c.dob.value).getFullYear() - by) <= 1);
    // Ambiguous without a birth year → skip rather than show a stranger.
    if (ok.length === 0 || (!by && new Set(ok.map((c) => c.img.value)).size > 1)) continue;
    const file = decodeURIComponent(ok[0].img.value.split("/Special:FilePath/")[1] ?? "");
    if (!file) continue;
    out.set(p.id, { url: commonsUrl(file), credit: `Wikimedia Commons: ${file}` });
  }
  return out;
}
