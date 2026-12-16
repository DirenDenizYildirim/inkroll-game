// Where level files come from.  The single-file build embeds every levels/*.json into
// globalThis.__LEVELS__ (tools/build.mjs); from source they are fetched next to the page.

export async function loadLevelFile(id) {
  const embedded = globalThis.__LEVELS__;
  if (embedded && embedded[id]) return JSON.parse(JSON.stringify(embedded[id]));
  const res = await fetch(`levels/${id}.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`level ${id}: HTTP ${res.status}`);
  return res.json();
}
