// Space groups: sets of spaces (Work, Personal, …) switched with the dots at the bottom
// of the sidebar, as in Zen's spaces. One group shows at a time: the spaces list and the
// agents list show only its spaces. Imported by space-groups (the dots and their popups),
// spaces-cjvnjde, agents-cjvnjde and menu-cjvnjde.
//
// A group is on a machine when that machine's spaces are in it; one with no spaces at
// all is on the machine whose screen made it. A screen shows the groups on the machines
// it shows: this Mac (its spaces and arch's) shows arch's groups and its own; arch's own
// screen only arch's. A space's group is shown on every screen that shows the space. A
// machine that can't be reached, or that's turned off (mods/machine-switch), is left out
// until it's back: its spaces, and the groups only its spaces are in.
//
// Shared "space.groups" (this screen's copy; ./share.js keeps all, listAt, gone, made,
// of and stamp in step with the other screens, through a file on each machine):
//   all:     [{ id, name, color }] every group, in dot order
//   list:    the groups this screen shows, in dot order (from the rest; what other mods read)
//   listAt:  when `all` last changed, on any screen (the newest wins)
//   gone:    { deleted group id: the group its spaces went to }
//   made:    { machine ("local": this one): [group ids made on its screen] }
//   of:      { space id: group id }
//   stamp:   { space id: when it was put in its group; 0: filed by default, not chosen }
//   last:    { group id: the space it showed last } (switching back shows it again; this screen's)
//   current: the group shown (this screen's)
// A space not in `of` yet counts as the current group's until sync() files it there:
// a new space joins the group you're in, wherever it was made.
// Only space-groups calls sync(); the moves below are made from clicks.

import { spaces, machines, shared, setShared, run } from "herdr";

export const KEY = "space.groups";
// Set while a space row is dragged out of the spaces list, so a dot can take it.
export const DRAG = "space-groups.drag";
// Each main checkout's worktree spaces ({ space id: [space ids] }). Written by
// spaces-cjvnjde, the only mod that knows the spaces' git.
export const WORKTREES = "space.worktrees";
export const COLORS = ["ansi4", "ansi5", "ansi6", "ansi2", "ansi3", "ansi1"];
// The same strong colors as the spaces list's avatars.
export const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };
export const fill = (t, color) => (color?.startsWith("#") ? color : MARK[color] ?? t[color] ?? t.accent);

const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };

export const plain = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

// A stored list of groups, cleaned (from this screen's state or a machine's file).
export function cleanList(v) {
  return (Array.isArray(v) ? v : [])
    .filter((g) => g && typeof g.id === "string")
    .map((g) => ({ id: g.id, name: typeof g.name === "string" && g.name ? g.name : "Group", color: typeof g.color === "string" ? g.color : COLORS[0] }));
}
const MAIN = { id: "main", name: "Main", color: COLORS[0] };
const untouched = (list) => !list.length || (list.length === 1 && list[0].id === MAIN.id && list[0].name === MAIN.name);

// The group `g` is now: itself, or where a deleted one's spaces went. Null: no such group.
export function follow(st, g) {
  const ids = new Set(st.all.map((x) => x.id));
  for (let n = 0; n < 32 && typeof g === "string" && !ids.has(g); n++) g = st.gone[g];
  return ids.has(g) ? g : null;
}

// A time after `prev`: a change made here beats what it was made from, even when
// another screen's clock runs ahead.
export const after = (prev) => Math.max(Date.now(), (Number(prev) || 0) + 1);

export const LOCAL = "local";
// The machine a space id is on: remote ids carry it ("arch/sp1…").
export const machineOfId = (id) => (id.includes("/") ? id.split("/")[0] : LOCAL);

// The groups on machine `m`: its spaces' groups and the ones made on its screen.
export function groupsOn(st, m) {
  const on = new Set(st.made[m] ?? []);
  for (const [id, g] of Object.entries(st.of)) if (machineOfId(id) === m) on.add(g);
  return on;
}

// Machines turned off on this computer ({ name: what it was }; mods/machine-switch is its
// only writer). herdr-core has forgotten one until it's turned on again, so it's in
// neither machines() nor spaces(); its spaces' groups are still in `of` here.
const OFF = "machines.off";
const turnedOff = () => plain(shared(OFF));

// A remote machine whose spaces can't be used now (`m`: a space's machine, or a machine
// key): it can't be reached (Herdr keeps its last known spaces in spaces()), or it's
// turned off. They're left out, and so are the groups only it has. Their places are kept.
// One that's back in machines() goes by its layout, even while its off record is still
// there (being turned on, or added again in Settings).
export function away(m) {
  if (!m || m === LOCAL) return false;
  const live = machines().find((x) => x.name === m);
  return live ? live.layout === "unavailable" : Object.prototype.hasOwnProperty.call(turnedOff(), m);
}

// The groups this screen shows, in dot order: the ones on the machines it shows (not
// ones that can't be reached or are off). Never none: then the first group.
function shownList(st) {
  // A turned-off machine is still one this screen shows: a group its spaces are in is
  // theirs, not an empty one made here, so it goes with them instead of staying as a dot.
  const here = new Set([LOCAL, ...machines().map((x) => x.name ?? LOCAL), ...Object.keys(turnedOff())]);
  const on = new Set(), used = new Set();
  for (const [id, g] of Object.entries(st.of)) {
    const m = machineOfId(id);
    if (!here.has(m)) continue;
    used.add(g);
    if (!away(m)) on.add(g);
  }
  // Where it was made counts only while it has no spaces (that this screen knows of).
  for (const m of here) if (!away(m)) for (const g of st.made[m] ?? []) if (!used.has(g)) on.add(g);
  const list = st.all.filter((g) => on.has(g.id));
  return list.length ? list : st.all.slice(0, 1);
}

// The stored state, whole and safe to change (a copy).
export function read() {
  const s = plain(JSON.parse(JSON.stringify(shared(KEY) ?? {})));
  const all = cleanList("all" in s ? s.all : s.list);
  // Kept before groups were shared between screens: groups made here beat a screen
  // that never made any (1 vs 0); every later change carries its real time.
  const old = typeof s.listAt !== "number";
  const rank = untouched(all) ? 0 : 1;
  if (!all.length) all.push({ ...MAIN });
  const of = plain(s.of), stamp = plain(s.stamp);
  if (old) for (const id of Object.keys(of)) stamp[id] ??= rank;
  const made = {};
  for (const [m, gs] of Object.entries(plain(s.made))) if (Array.isArray(gs)) made[m] = gs.filter((g) => typeof g === "string");
  // Kept before groups were per machine: they were made on the screen that shows
  // other machines too, not on a machine's own screen (which only took them over).
  if (!("made" in s) && (Object.keys(of).some((id) => id.includes("/")) || machines().some((m) => m.name))) made[LOCAL] = all.map((g) => g.id);
  const st = { all, list: [], listAt: old ? rank : s.listAt, gone: plain(s.gone), made, of, stamp, last: plain(s.last), current: s.current };
  st.list = shownList(st);
  st.current = shown(st, follow(st, s.current)) ?? st.list[0].id;
  return st;
}

// `g` when this screen shows it, else null.
const shown = (st, g) => (st.list.some((x) => x.id === g) ? g : null);

// Keys sorted, so the same state always compares equal however it was stored.
export function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

// Saves `st`, with the shown list worked out again from it (a change can show or hide a group).
export function write(st) {
  st.list = shownList(st);
  st.current = shown(st, st.current) ?? st.list[0].id;
  const next = { all: st.all, list: st.list, listAt: st.listAt, gone: st.gone, made: st.made, of: st.of, stamp: st.stamp, last: st.last, current: st.current };
  if (canon(next) !== canon(shared(KEY))) setShared(KEY, next);
}

// The part other screens get, to tell when there's something to send.
export const signature = (st) => canon({ all: st.all, listAt: st.listAt, gone: st.gone, made: st.made, of: st.of, stamp: st.stamp });

export const groupOf = (st, id) => (st.list.some((g) => g.id === st.of[id]) ? st.of[id] : st.current);
export const current = (st) => st.list.find((g) => g.id === st.current);

// Whether a machine's spaces can be seen now: an offline machine's (its last known ones
// in spaces(), or none while loading) may be out of date, so their places are kept.
function visible(key) {
  const m = machines().find((x) => (x.name ?? "local") === key);
  return m ? m.layout === "ready" : key === "local";
}

// The most urgent agent state in each group (blocked > done > working > idle).
export function urgency(st = read()) {
  const out = {};
  for (const s of spaces()) {
    if (away(s.machine)) continue;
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
  const groups = new Set(st.all.map((g) => g.id));
  for (const [id, g] of Object.entries(st.of)) {
    const to = follow(st, g);
    if (!to || (!ids.has(id) && visible(machineOfId(id)))) delete st.of[id];
    else st.of[id] = to;
  }
  for (const id of Object.keys(st.stamp)) if (!(id in st.of)) delete st.stamp[id];
  for (const [g, id] of Object.entries(st.last)) if (!groups.has(g) || (!ids.has(id) && visible(machineOfId(id)))) delete st.last[g];
  const all = new Set(st.all.map((g) => g.id));
  for (const m of Object.keys(st.made)) st.made[m] = st.made[m].filter((g) => all.has(g));

  for (const s of sp) {
    if (s.id in st.of) continue;
    // Made here (a new space is shown at once): chosen, into the group you're in.
    // Arriving from another screen or a script: a default that the group it was given
    // there beats, kept to one already on its machine so it adds no group there.
    const mine = memo.seen && s.active;
    let g = st.current;
    if (!mine) {
      const on = groupsOn(st, s.machine ?? LOCAL);
      if (!on.has(g)) g = st.all.find((x) => on.has(x.id))?.id ?? g;
    }
    st.of[s.id] = g;
    st.stamp[s.id] = mine ? Date.now() : 0;
  }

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
  const mine = sp.filter((s) => !away(s.machine) && groupOf(st, s.id) === id);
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

// The spaces that move with `spaceId`: itself and, for a repo's main checkout, its
// worktree spaces in the same group (the ones the list shows under it). A worktree
// already filed in another group stays there.
export function moving(st, spaceId) {
  const from = groupOf(st, spaceId);
  const live = new Set(spaces().map((s) => s.id));
  const kids = plain(shared(WORKTREES))[spaceId];
  return [spaceId, ...(Array.isArray(kids) ? kids : [])
    .filter((k) => typeof k === "string" && k !== spaceId && live.has(k) && groupOf(st, k) === from)];
}

// Puts a space in group `id`, with its worktrees (see moving). The shown space
// leaving the group you're in: its nearest neighbor there is shown instead (if any is left).
export function moveSpace(spaceId, id) {
  const st = read();
  const from = groupOf(st, spaceId);
  if (!st.list.some((g) => g.id === id) || from === id) return;
  const ids = new Set(moving(st, spaceId));
  for (const s of ids) { st.of[s] = id; st.stamp[s] = after(st.stamp[s]); }
  if (ids.has(st.last[from])) delete st.last[from];
  const was = st.current;
  write(st);
  if (from !== was) return;
  // Its last spaces on this screen's machines moved out, the group you're in isn't
  // shown any more: go along with them.
  if (!st.list.some((g) => g.id === from)) { select(id); return; }
  const sp = spaces();
  const at = sp.findIndex((s) => s.active && ids.has(s.id));
  if (at < 0) return;
  const near = sp.map((s, i) => ({ s, d: Math.abs(i - at) + (i < at ? 0 : 0.5) }))
    .filter(({ s }) => !ids.has(s.id) && !away(s.machine) && groupOf(st, s.id) === from)
    .sort((a, b) => a.d - b.d)[0];
  if (near) run("space.select", { id: near.s.id });
}

// A new group at the end, "Group N" in its least used color. Returns its id.
// It's on this machine (made on its screen), so it shows here, and on other screens
// that show this machine.
export function create(name) {
  const st = read();
  const names = new Set(st.all.map((g) => g.name));
  let n = st.list.length + 1;
  while (names.has(`Group ${n}`)) n++;
  const uses = (c) => st.list.filter((g) => g.color === c).length;
  const color = COLORS.reduce((best, c) => (uses(c) < uses(best) ? c : best));
  let id = `g${Date.now().toString(36)}`;
  while (st.all.some((g) => g.id === id)) id += "x";
  st.all.push({ id, name: name || `Group ${n}`, color });
  (st.made[LOCAL] ??= []).push(id);
  st.listAt = after(st.listAt);
  write(st);
  return id;
}

// name or color.
export function update(id, patch) {
  const st = read();
  const g = st.all.find((x) => x.id === id);
  if (!g) return;
  if (typeof patch.name === "string" && patch.name.trim()) g.name = patch.name.trim();
  if ("color" in patch) g.color = patch.color;
  st.listAt = after(st.listAt);
  write(st);
}

// Moves a dot one place (`by`: -1 or 1) past its neighbor among the shown ones.
export function shift(id, by) {
  const st = read();
  const i = st.list.findIndex((g) => g.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= st.list.length) return;
  const other = st.list[j].id;
  const [g] = st.all.splice(st.all.findIndex((x) => x.id === id), 1);
  const at = st.all.findIndex((x) => x.id === other);
  st.all.splice(by < 0 ? at : at + 1, 0, g);
  st.listAt = after(st.listAt);
  write(st);
}

// Deletes a group everywhere; its spaces go to the dot before it (else after). Never the
// last one shown. Remembered in `gone`, so its spaces on machines this screen can't see
// follow too.
export function remove(id) {
  const st = read();
  const i = st.list.findIndex((g) => g.id === id);
  if (i < 0 || st.list.length < 2) return;
  const to = (st.list[i - 1] ?? st.list[i + 1]).id;
  for (const [s, g] of Object.entries(st.of)) if (g === id) st.of[s] = to;
  st.gone[id] = to;
  st.listAt = after(st.listAt);
  st.all = st.all.filter((g) => g.id !== id);
  for (const m of Object.keys(st.made)) st.made[m] = st.made[m].filter((g) => g !== id);
  delete st.last[id];
  const inIt = st.current === id;
  if (inIt) st.current = to;
  write(st);
  if (inIt) select(to);
}

// Where a deleted group's spaces would go.
export function heir(st, id) {
  const i = st.list.findIndex((g) => g.id === id);
  return st.list[i - 1] ?? st.list[i + 1] ?? null;
}
