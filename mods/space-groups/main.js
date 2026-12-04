// Space groups, as in Zen's spaces: a row of dots at the bottom of the sidebar, one
// per group of spaces (Work, Personal, …). Click a dot to show that group (and the
// space it showed last); right-click it to rename it, color it, move it or delete it;
// + makes one. Drag a space from the list onto a dot to move it there (or the space
// menu's "Move to group…"); a checkout's worktrees in the group go with it. A dot
// that isn't shown gets a small mark when an agent there needs you. At the right
// end, Machines (on and off, mods/machine-switch; only once there's another machine)
// and Settings (this row is the sidebar's footer).
//
// The state and every change to it are in ./groups.js; this mod is its only writer
// (spaces-cjvnjde and agents-cjvnjde read it to filter). ./share.js shares it with
// Herdr on other computers, through a file on each machine.
//
// As a layout block it draws the dots. As an overlay: props().menu (a group id) is
// that group's menu, props().move (a space id) the list of groups to move it to.
// Commands (keys.json `space-groups.next`, the palette): next, prev, new, delete (the
// shown group; its spaces go to the dot before it).

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { spaces, machines, theme, shared, layout, props, openOverlay, closeOverlay, nextCommand, checking, run, updates, window } from "herdr";
import { DRAG, COLORS, fill, read, sync, select, step, moveSpace, moving, create, update, shift, remove, heir, groupOf, urgency, signature, away } from "./groups.js";
import { share } from "./share.js";

const ICONS = "mods/workspace-chrome";
const CELL = 24;
const ROW = 28;
// How often the machines' files are looked at for other screens' changes: often while
// this window is in front, rarely behind. A change made here goes out within a second.
const SHARE_FRONT = 3000;
const SHARE_BEHIND = 30000;

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;
// Only what needs the person gets a mark.
const attention = (s) => (s === "blocked" || s === "done" ? s : null);

export default class SpaceGroups extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.kind = p.menu ? "menu" : p.move ? "move" : "bar";
    this.memo = {};
    this.dropAt = null; // the dot a dragged space is over
    this.dragId = null;
    if (this.kind === "menu") {
      const g = read().list.find((x) => x.id === p.menu);
      this.name = g?.name ?? "";
      this.input = InputState.new({ value: this.name, placeholder: "Group name" });
      if (this.name) this.input.set_selected_range({ start: 0, end: this.name.length });
      this.input.on("change", () => { this.name = this.input.value(); });
      this.input.on("submit", () => { this.saveName(); closeOverlay(props()?.overlay); });
      this.input.focus();
      cx.timer.after(300, () => this.input.focus());
      return;
    }
    if (this.kind === "move") {
      this.handle = cx.focus_handle();
      const st = read();
      this.sel = Math.max(0, st.list.findIndex((g) => g.id === groupOf(st, p.move)));
      this.handle.focus();
      return;
    }
    if (checking()) return;
    this.round = { sig: null, at: 0, busy: false }; // the last round with the other screens
    // Following the shown space while the sidebar is hidden and nothing draws this.
    cx.timer.every(1000, (cx) => { sync(this.memo); this.share(cx); });
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "next") step(1);
        else if (c === "prev") step(-1);
        else if (c === "new") this.newGroup();
        else if (c === "delete") remove(read().current);
        cx.notify();
      }
    });
  }

  async close() {
    if (this.kind === "menu") this.saveName();
  }

  // A round with the other screens (./share.js): now when something changed here,
  // else when one is due.
  share(cx) {
    const s = this.round;
    if (s.busy) return;
    const every = window()?.active ? SHARE_FRONT : SHARE_BEHIND;
    if (signature(read()) === s.sig && Date.now() - s.at < every) return;
    s.busy = true;
    cx.spawn(async () => {
      try { await share(); } catch (e) { console.log(`space-groups: sharing failed: ${e?.message ?? e}`); }
      Object.assign(s, { sig: signature(read()), at: Date.now(), busy: false });
    });
  }

  saveName() {
    const id = props()?.menu;
    if (id && this.name.trim()) update(id, { name: this.name });
  }

  render() {
    if (this.kind === "menu") return this.renderMenu();
    if (this.kind === "move") return this.renderMove();
    sync(this.memo);
    return this.renderBar();
  }

  // ── the dots ────────────────────────────────────────────────────────────────

  // Popups open at the pointer.
  newGroup() {
    const id = create();
    select(id);
    this.openMenu(id);
  }

  openMenu(id) {
    openOverlay({ mod: "space-groups", kind: "popup", width: 240, height: 420, props: { menu: id } });
  }

  // The release ending a drag: the space goes to the dot it's over. Done from the
  // window's release, not the dot's, since spaces-cjvnjde clears DRAG on that same
  // release (the space was noted when the pointer came over the dot).
  drop() {
    const [space, id] = [this.dragId, this.dropAt];
    this.dragId = null;
    this.dropAt = null;
    if (space && id) moveSpace(space, id);
  }

  dot(g, st, urgent, t, compact) {
    const on = g.id === st.current;
    const target = this.dropAt === g.id && g.id !== st.current;
    const mark = on ? null : attention(urgent[g.id]);
    const count = spaces().filter((s) => !away(s.machine) && groupOf(st, s.id) === g.id).length;
    return div().id(`sg-${g.id}`).relative().size(CELL).flex_none().flex().items_center().justify_center().rounded(7)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .when(target, (el) => el.bg(t.selected).border_1().border_color(t.accent))
      .tooltip(compact && st.list.length > 1 ? `${g.name}: click for the next group` : `${g.name} · ${count} space${count === 1 ? "" : "s"}`)
      .on_click(() => (compact ? step(1) : select(g.id)))
      .on_mouse_down("right", () => this.openMenu(g.id))
      .on_mouse_move((_e, cx) => {
        const dragging = shared(DRAG);
        if (!dragging) return;
        this.dragId = dragging;
        if (this.dropAt !== g.id) { this.dropAt = g.id; cx.notify(); }
      })
      .on_hover((over, cx) => { if (!over && this.dropAt === g.id) { this.dropAt = null; cx.notify(); } })
      .child(div().rounded_full().bg(fill(t, g.color))
        .when(on, (el) => el.size(10))
        .when(!on, (el) => el.size(7).opacity(0.5)))
      .when(Boolean(mark), (el) => el.child(div().absolute().top(3).right(3).size(5).rounded_full().bg(t[mark])));
  }

  renderBar() {
    const t = theme();
    const st = read();
    const urgent = urgency(st);
    const compact = narrow();
    const root = h_flex().id("space-groups").size_full().bg(t.chrome).border_t(1).border_color(t.border).items_center()
      .on_window_mouse_up("left", (_e, cx) => {
        if (this.dropAt || this.dragId) { this.drop(); cx.notify(); }
      });
    const button = (id, icon, tip, action) => div().id(id).relative().size(CELL).flex_none().flex().items_center().justify_center().rounded(7)
      .text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip).on_click(action).child(svg(`${ICONS}/${icon}.svg`).size(13));
    // Settings, with the dot the footer had when an update is ready.
    const settings = button("sg-settings", "settings", "Settings", () => run("app.settings"))
      .when(Boolean(updates().app.ready), (el) => el.child(div().absolute().top(3).right(3).size(5).rounded_full().bg(t.accent)));
    // Machines on and off (mods/machine-switch keeps shared "machines.off"), once there's another one.
    const offStore = shared("machines.off");
    const off = offStore && typeof offStore === "object" && !Array.isArray(offStore) ? Object.keys(offStore).sort() : [];
    const machineButton = machines().some((m) => m.name) || off.length
      ? button("sg-machines", "server", off.length ? `Machines · off: ${off.join(", ")}` : "Machines: turn on or off",
        () => openOverlay({ mod: "machine-switch", kind: "popup", width: 280, height: 360 }))
      : null;
    if (compact) {
      // The rail: the shown group's dot (a mark when another group needs you), and Settings.
      const g = st.list.find((x) => x.id === st.current);
      const away = st.list.some((x) => x.id !== st.current && attention(urgent[x.id]));
      return root.justify_center()
        .child(div().relative().child(this.dot(g, st, urgent, t, true))
          .when(away, (el) => el.child(div().absolute().top(3).right(3).size(5).rounded_full().bg(t.blocked))))
        .child(settings);
    }
    return root.px(10).gap(2)
      .child(h_flex().flex_1().min_w(0).gap(2).items_center().overflow_x_hidden()
        .children(st.list.map((g) => this.dot(g, st, urgent, t, false))))
      .child(button("sg-new", "plus", "New group", () => this.newGroup()))
      .when(Boolean(machineButton), (el) => el.child(machineButton))
      .child(settings);
  }

  // ── a group's menu (props.menu) ─────────────────────────────────────────────

  renderMenu() {
    const t = theme();
    const st = read();
    const id = props()?.menu;
    const g = st.list.find((x) => x.id === id);
    const close = () => closeOverlay(props()?.overlay);
    if (!g) return div().p(10).bg(t.popover).text_size(12).text_color(t.dim).child("This group is gone.");
    const i = st.list.indexOf(g);
    const row = (key, icon, text, action) => h_flex().id(key).h(ROW).px(8).gap(8).flex_none().items_center().rounded(6)
      .text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(action)
      .child(svg(icon).size(13).flex_none().text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().child(text));
    const swatch = (c) => div().id(`sg-color-${c}`).size(22).flex_none().flex().items_center().justify_center().rounded_full()
      .cursor_pointer().when(g.color === c, (el) => el.border_2().border_color(t.foreground))
      .on_click(() => update(id, { color: c }))
      .child(div().size(14).rounded_full().bg(fill(t, c)));
    const arrow = (key, icon, by, tip) => div().id(key).size(22).flex_none().flex().items_center().justify_center().rounded(6)
      .text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip).on_click(() => shift(id, by)).child(svg(`${ICONS}/${icon}.svg`).size(12));
    const to = heir(st, id);

    return v_flex().id("sg-menu").w_full().p(4).bg(t.popover).text_size(12.8).text_color(t.foreground)
      .child(div().p(4).child(Input.new(this.input).h(30).px(8).rounded(7).border_1().border_color(t.accent).bg(t.background).text_size(12.8).text_color(t.foreground)))
      .child(h_flex().px(6).py(4).gap(4).items_center()
        .children(COLORS.map(swatch))
        .child(div().flex_1())
        .when(i > 0, (el) => el.child(arrow("sg-left", "chevron-left", -1, "Move left")))
        .when(i < st.list.length - 1, (el) => el.child(arrow("sg-right", "chevron-right", 1, "Move right"))))
      .when(Boolean(to), (el) => el
        .child(div().h(1).mx(4).my(4).flex_none().bg(t.border))
        .child(row("sg-delete", `${ICONS}/x.svg`, "Delete group", () => { close(); remove(id); }))
        .child(div().px(8).pb(4).text_size(11).text_color(t.dim).child(`Its spaces move to ${to?.name}.`)));
  }

  // ── move a space to a group (props.move) ────────────────────────────────────

  moveTo(i, cx) {
    const st = read();
    const space = props()?.move;
    closeOverlay(props()?.overlay);
    if (i < st.list.length) { moveSpace(space, st.list[i].id); return; }
    // "New group": made, the space put there, and its menu opened to name it.
    const id = create();
    moveSpace(space, id);
    this.openMenu(id);
  }

  key(e, cx) {
    const n = read().list.length + 1;
    if (e.key === "escape") { closeOverlay(props()?.overlay); cx.stop_propagation(); return; }
    if (e.key === "down" || e.key === "up") {
      this.sel = (this.sel + (e.key === "down" ? 1 : n - 1)) % n;
      cx.notify(); cx.stop_propagation(); return;
    }
    if (e.key === "enter" || e.key === "space") { this.moveTo(this.sel, cx); cx.stop_propagation(); }
  }

  renderMove() {
    const t = theme();
    const st = read();
    const space = spaces().find((s) => s.id === props()?.move);
    const mine = space ? groupOf(st, space.id) : null;
    // Its worktrees go along (moveSpace): say so.
    const along = space ? moving(st, space.id).length - 1 : 0;
    const title = `Move ${space?.name ?? "space"}${along ? ` and its ${along === 1 ? "worktree" : `${along} worktrees`}` : ""} to`;
    const row = (i, key, lead, text, on) => h_flex().id(key).h(ROW).px(8).gap(8).flex_none().items_center().rounded(6)
      .when(i === this.sel, (el) => el.bg(t.selected))
      .on_mouse_move((_e, cx) => { if (this.sel !== i) { this.sel = i; cx.notify(); } })
      .on_click((_e, cx) => this.moveTo(i, cx))
      .child(lead)
      .child(div().flex_1().min_w(0).truncate().child(text))
      .when(on, (el) => el.child(svg(`${ICONS}/check.svg`).size(14).flex_none()));
    const dot = (g) => h_flex().size(13).flex_none().items_center().justify_center().child(div().size(9).rounded_full().bg(fill(t, g.color)));
    return v_flex().id("sg-move").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .w_full().p(4).bg(t.popover).text_size(12.8).text_color(t.foreground)
      .child(div().px(8).pt(4).pb(4).text_size(11).text_color(t.dim).truncate().child(title))
      .children(st.list.map((g, i) => row(i, `sg-to-${g.id}`, dot(g), g.name, g.id === mine)))
      .child(div().h(1).mx(4).my(4).flex_none().bg(t.border))
      .child(row(st.list.length, "sg-to-new", svg(`${ICONS}/plus.svg`).size(13).flex_none().text_color(t.muted), "New group", false));
  }
}
