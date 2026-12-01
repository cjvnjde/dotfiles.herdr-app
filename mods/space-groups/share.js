// Space groups on every screen. Each machine keeps a file, space-groups.json in its
// ~/.config/herdr-app, with every group (names, colors, order) and what's on THAT
// machine: the group of each of its own spaces (by the space's id there) and the groups
// made on its screen. A screen reads and writes the files of the machines it shows: a
// Mac that shows its own spaces and arch's uses both files, arch's own screen only
// arch's. So which groups a screen shows (groups.js: those on its machines) is the same
// wherever that machine is shown, and a screen never touches spaces it can't see.
//
// Merging, the same on every screen: the newest group list wins (listAt; a tie goes by
// content); each space's newest choice wins (stamp; a tie goes to the file); groups made
// on a machine add up; deleted groups are remembered (gone), so their spaces follow on
// screens that didn't see the delete. Writes only land if the file is still as it was
// read: a screen that loses a race merges again on the next round.
//
// A file: { v: 1, list (every group), listAt, gone, made: [group ids],
//           of: { space id there: [group id, stamp] } }

import { exec, readTextFile, writeTextFile, appHome, machines, spaces } from "herdr";
import { read, write, canon, cleanList, plain, follow, LOCAL } from "./groups.js";

const NAME = "space-groups.json";
// Another machine's file, found there (its app folder, as appHome() is here).
const FILE = 'f="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/space-groups.json"';
// A space another screen filed that this one doesn't see yet (just made there) keeps
// its entry this long; after that an unknown space's entry is a closed one's.
const YOUNG = 120000;

async function load(m) {
  if (m === null) return readTextFile(`${appHome()}/${NAME}`);
  const r = await exec("sh", ["-c", `${FILE}; [ -f "$f" ] || exit 3; cat "$f"`], { on: m, timeout: 10000 });
  if (r.code === 3) return null;
  if (r.code !== 0) throw new Error(r.stderr || `exit ${r.code}`);
  return r.stdout;
}

// Writes `text` only if the file still reads `expected` (null: still absent). False when it didn't.
async function save(m, text, expected) {
  if (m === null) {
    try { await writeTextFile(`${appHome()}/${NAME}`, text, expected); return true; } catch { return false; }
  }
  // "$(cat; printf x)" keeps trailing newlines, so the comparison is exact.
  const script = `${FILE}
if [ -f "$f" ]; then [ "$2" = 1 ] && [ "$(cat "$f"; printf x)" = "$3"x ] || exit 3; else [ "$2" = 0 ] || exit 3; fi
mkdir -p "\${f%/*}" && printf %s "$1" > "$f.$$" && mv -f "$f.$$" "$f"`;
  const r = await exec("sh", ["-c", script, "sh", text, expected === null ? "0" : "1", expected ?? ""], { on: m, timeout: 10000 });
  return r.code === 0;
}

// A file's content, cleaned; null when it isn't one.
export function parse(text) {
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  const of = {};
  for (const [id, e] of Object.entries(plain(d.of))) {
    if (Array.isArray(e) && typeof e[0] === "string" && typeof e[1] === "number") of[id] = [e[0], e[1]];
  }
  const gone = Object.fromEntries(Object.entries(plain(d.gone)).filter(([, g]) => typeof g === "string"));
  const made = Array.isArray(d.made) ? d.made.filter((g) => typeof g === "string") : [];
  return { v: 1, list: cleanList(d.list), listAt: typeof d.listAt === "number" ? d.listAt : 0, gone, made, of };
}

const newer = (a, b) => a.listAt > b.listAt || (a.listAt === b.listAt && canon(a.list) > canon(b.list));
const machineOf = (id) => (id.includes("/") ? id.split("/")[0] : null);

// The merge, without reading or writing anything. `st`: this screen's state (read());
// `files`: [{ m: machine name (null: this one), text, doc: parse(text) }] for the machines
// read; `sp`: spaces(). Returns this screen's new state and the files to write.
export function merge(st, files, sp, now = Date.now()) {
  st = JSON.parse(JSON.stringify(st));
  let best = { list: st.all, listAt: st.listAt };
  for (const f of files) if (f.doc?.list.length && newer(f.doc, best)) best = f.doc;
  const gone = Object.assign({}, ...files.map((f) => f.doc?.gone ?? {}), st.gone);
  let list = best.list.filter((g) => !(g.id in gone));
  if (!list.length) { list = best.list.slice(0, 1); delete gone[list[0].id]; }
  Object.assign(st, { all: list, listAt: best.listAt, gone });
  const ids = new Set(list.map((g) => g.id));

  // This screen's entries, through deletions; one whose group is unknown is dropped
  // (sync() files it again where it's shown).
  for (const [id, g] of Object.entries(st.of)) {
    const to = follow(st, g);
    if (to) st.of[id] = to;
    else { delete st.of[id]; delete st.stamp[id]; }
  }
  st.current = follow(st, st.current) ?? list[0].id;

  const writes = [];
  for (const { m, text, doc } of files) {
    const key = m ?? LOCAL;
    const made = [...new Set([...(doc?.made ?? []), ...(st.made[key] ?? [])])].filter((g) => ids.has(g)).sort();
    st.made[key] = made;
    const prefix = m === null ? "" : `${m}/`;
    const live = new Set(sp.filter((s) => (s.machine ?? null) === m).map((s) => s.id.slice(prefix.length)));
    const fileOf = doc?.of ?? {};
    const mine = Object.keys(st.of).filter((id) => machineOf(id) === m).map((id) => id.slice(prefix.length));
    const of = {};
    for (const bare of new Set([...Object.keys(fileOf), ...mine])) {
      const id = prefix + bare;
      const there = fileOf[bare];
      const here = id in st.of ? [st.of[id], st.stamp[id] ?? 0] : null;
      const [g0, at] = !here ? there : !there ? here : here[1] > there[1] ? here : there;
      const g = follow(st, g0);
      if (!g) continue;
      if (!live.has(bare)) {
        if (at > 0 && now - at < YOUNG) of[bare] = [g, at];
        continue;
      }
      of[bare] = [g, at];
      st.of[id] = g;
      st.stamp[id] = at;
    }
    const next = { v: 1, list, listAt: st.listAt, gone, made, of };
    if (!doc || canon(next) !== canon(doc)) writes.push({ m, text: JSON.stringify(next), expected: text });
  }
  return { st, writes };
}

// One round: read the files of the machines shown now, merge, write what changed.
export async function share() {
  const ready = (name) => {
    const m = machines().find((x) => (x.name ?? null) === name);
    return m ? m.layout === "ready" : name === null;
  };
  const names = [...new Set([null, ...machines().map((x) => x.name ?? null)])].filter(ready);
  const files = (await Promise.all(names.map(async (m) => {
    try {
      const text = await load(m);
      return { m, text, doc: text === null ? null : parse(text) };
    } catch { return null; } // away: its file waits for the next round
  }))).filter(Boolean);
  if (!files.length) return;
  // Read after the files arrive, and written before anything else runs: a click made
  // meanwhile is in it.
  const { st, writes } = merge(read(), files, spaces());
  write(st);
  await Promise.all(writes.map((w) => save(w.m, w.text, w.expected).catch(() => false)));
}
