// Space groups: sets of spaces (Work, Personal, …) switched with the dots at the bottom
// of the sidebar, as in Zen's spaces. One group shows at a time: the spaces list and the
// agents list show only its spaces. Imported by space-groups (the dots and their popups),
// spaces-cjvnjde, agents-cjvnjde and menu-cjvnjde.
//
// Shared "space.groups":
//   list:    [{ id, name, color }] in dot order
//   of:      { space id: group id }
//   last:    { group id: the space it showed last } (switching back shows it again)
//   current: the group shown
// A space not in `of` yet counts as the current group's until sync() files it there:
// a new space joins the group you're in, wherever it was made.
// Only space-groups calls sync(); the moves below are made from clicks.

import { spaces, machines, shared, setShared, run } from "herdr";

export const KEY = "space.groups";
// Set while a space row is dragged out of the spaces list, so a dot can take it.
export const DRAG = "space-groups.drag";
export const COLORS = ["ansi4", "ansi5", "ansi6", "ansi2", "ansi3", "ansi1"];
// The same strong colors as the spaces list's avatars.
export const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };
export const fill = (t, color) => (color?.startsWith("#") ? color : MARK[color] ?? t[color] ?? t.accent);

const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
const plain = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

// The stored state, whole and safe to change (a copy).
export function read() {
  const s = plain(JSON.parse(JSON.stringify(shared(KEY) ?? {})));
  const list = (Array.isArray(s.list) ? s.list : [])
    .filter((g) => g && typeof g.id === "string")
    .map((g) => ({ id: g.id, name: typeof g.name === "string" && g.name ? g.name : "Group", color: g.color ?? COLORS[0] }));
  if (!list.length) list.push({ id: "main", name: "Main", color: COLORS[0] });
  const current = list.some((g) => g.id === s.current) ? s.current : list[0].id;
  return { list, of: plain(s.of), last: plain(s.last), current };
}

// Keys sorted, so the same state always compares equal however it was stored.
function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

export function write(st) {
  const next = { list: st.list, of: st.of, last: st.last, current: st.current };
  if (canon(next) !== canon(shared(KEY))) setShared(KEY, next);
}

export const groupOf = (st, id) => (st.list.some((g) => g.id === st.of[id]) ? st.of[id] : st.current);
export const current = (st) => st.list.find((g) => g.id === st.current);

// The machine a space id is on: remote ids carry it ("arch/sp1…").
const machineOfId = (id) => (id.includes("/") ? id.split("/")[0] : "local");

// Whether a machine's spaces can be seen now: an offline machine's spaces are missing
// from spaces() but come back, so their places are kept.
function visible(key) {
  const m = machines().find((x) => (x.name ?? "local") === key);
  return m ? m.layout === "ready" : key === "local";
}

// The most urgent agent state in each group (blocked > done > working > idle).
export function urgency(st = read()) {
  const out = {};
  for (const s of spaces()) {
    const g = groupOf(st, s.id);
    if ((RANK[s.status] ?? 0) > (RANK[out[g]] ?? 0)) out[g] = s.status;
  }
  return out;
}

// Keeps the state in step with the spaces: files new ones into the group you're in,
// forgets closed ones, and follows the shown space into its group when it was picked
// from somewhere else (an agent row, the picker, space.next). `memo` is the caller's
// own object, kept between calls.
export function sync(memo) {
  const st = read();
  const sp = spaces();
  const ids = new Set(sp.map((s) => s.id));
  const groups = new Set(st.list.map((g) => g.id));
  for (const [id, g] of Object.entries(st.of)) if (!groups.has(g) || (!ids.has(id) && visible(machineOfId(id)))) delete st.of[id];
  for (const [g, id] of Object.entries(st.last)) if (!groups.has(g) || (!ids.has(id) && visible(machineOfId(id)))) delete st.last[g];

  for (const s of sp) st.of[s.id] ??= st.current;

  const active = sp.find((s) => s.active);
  if (active) {
    const g = groupOf(st, active.id);
    // Not on the first look: after a restart the group you were in stays, even when
    // the shown space is another group's (you'd switched to an empty one).
    if (memo.active !== active.id && memo.seen) st.current = g;
    memo.active = active.id;
    st.last[g] = active.id;
  }
  memo.seen = true;
  write(st);
}

// Shows group `id`, and the space it showed last (else its first).
export function select(id) {
  const st = read();
  if (!st.list.some((g) => g.id === id)) return;
  st.current = id;
  write(st);
  const sp = spaces();
  if (sp.some((s) => s.active && groupOf(st, s.id) === id)) return;
  const mine = sp.filter((s) => groupOf(st, s.id) === id);
  const target = mine.find((s) => s.id === st.last[id]) ?? mine[0];
  if (target) run("space.select", { id: target.id });
}

// The group `by` places along (wrapping).
export function step(by) {
  const st = read();
  const i = st.list.findIndex((g) => g.id === st.current);
  const n = st.list.length;
  if (n > 1) select(st.list[(((i + by) % n) + n) % n].id);
}

// Puts a space in group `id`. The shown space leaving the group you're in: its
// nearest neighbor there is shown instead (if any is left).
export function moveSpace(spaceId, id) {
  const st = read();
  const from = groupOf(st, spaceId);
  if (!st.list.some((g) => g.id === id) || from === id) return;
  st.of[spaceId] = id;
  if (st.last[from] === spaceId) delete st.last[from];
  write(st);
  const sp = spaces();
  const at = sp.findIndex((s) => s.id === spaceId);
  if (!sp[at]?.active || from !== st.current) return;
  const near = sp.map((s, i) => ({ s, d: Math.abs(i - at) + (i < at ? 0 : 0.5) }))
    .filter(({ s }) => s.id !== spaceId && groupOf(st, s.id) === from)
    .sort((a, b) => a.d - b.d)[0];
  if (near) run("space.select", { id: near.s.id });
}

// A new group at the end, "Group N" in its least used color. Returns its id.
export function create(name) {
  const st = read();
  const names = new Set(st.list.map((g) => g.name));
  let n = st.list.length + 1;
  while (names.has(`Group ${n}`)) n++;
  const uses = (c) => st.list.filter((g) => g.color === c).length;
  const color = COLORS.reduce((best, c) => (uses(c) < uses(best) ? c : best));
  let id = `g${Date.now().toString(36)}`;
  while (st.list.some((g) => g.id === id)) id += "x";
  st.list.push({ id, name: name || `Group ${n}`, color });
  write(st);
  return id;
}

// name or color.
export function update(id, patch) {
  const st = read();
  const g = st.list.find((x) => x.id === id);
  if (!g) return;
  if (typeof patch.name === "string" && patch.name.trim()) g.name = patch.name.trim();
  if ("color" in patch) g.color = patch.color;
  write(st);
}

// Moves a dot `by` places.
export function shift(id, by) {
  const st = read();
  const i = st.list.findIndex((g) => g.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= st.list.length) return;
  st.list.splice(j, 0, st.list.splice(i, 1)[0]);
  write(st);
}

// Deletes a group; its spaces go to the dot before it (else after). Never the last one.
export function remove(id) {
  const st = read();
  const i = st.list.findIndex((g) => g.id === id);
  if (i < 0 || st.list.length < 2) return;
  const to = (st.list[i - 1] ?? st.list[i + 1]).id;
  for (const [s, g] of Object.entries(st.of)) if (g === id) st.of[s] = to;
  st.list.splice(i, 1);
  delete st.last[id];
  const shown = st.current === id;
  if (shown) st.current = to;
  write(st);
  if (shown) select(to);
}

// Where a deleted group's spaces would go.
export function heir(st, id) {
  const i = st.list.findIndex((g) => g.id === id);
  return st.list[i - 1] ?? st.list[i + 1] ?? null;
}
