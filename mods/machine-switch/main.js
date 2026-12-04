// Machines on and off: a switch per machine (`hc machine ls`, without --temp ones).
//
// Off forgets the machine in herdr-core (`hc machine rm`), so nothing connects to it:
// no ssh line, so none of the forwards its ssh config sets up hold ports here. Its
// terminals keep running there. On adds it back the same way (`hc machine add`, same
// name), and its spaces, tabs and groups come back as they were: they live on that
// machine (space-groups keeps a missing machine's assignments, see groups.js `visible`,
// and hides the groups only an off machine's spaces are in, see groups.js `away`).
//
// What an off machine was is kept in shared "machines.off" ({ name: { name, target, via,
// session, at } }), written before it's removed so it's never lost. This mod is its only
// writer; spaces-cjvnjde and space-groups read it. A machine that's back in `hc machine ls`
// some other way (Settings → Machines) is taken off the list.
//
// Opened as a popup by the space-groups footer and a machine header's right-click in
// spaces-cjvnjde, and as a dialog from the palette (mod.json).

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { hc, theme, shared, setShared, checking } from "herdr";

const OFF = "machines.off";
const ICONS = "mods/workspace-chrome";
// While open: states change (connecting → connected) and other screens add machines.
const POLL = 3000;

const offList = () => {
  const v = shared(OFF);
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
};

// `hc <args> --json`: its output, or an Error with hc's own message.
async function ask(args) {
  const r = await hc([...args, "--json"]);
  if (r.code === 0) return r.stdout;
  let message;
  try { message = JSON.parse(r.stdout || r.stderr).error?.message; } catch {}
  throw new Error((message || r.stderr || r.stdout || "It didn't work.").trim());
}

export default class MachineSwitch extends View {
  init(_props, cx) {
    this.list = null; // hc machine ls, without temporary ones; null until read
    this.error = null;
    this.busy = {}; // name -> "off" | "on"
    this.failed = {}; // name -> what hc said
    this.loading = false;
    if (checking()) return;
    this.load(cx);
    cx.timer.every(POLL, (cx) => this.load(cx));
  }

  load(cx) {
    if (this.loading) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const list = JSON.parse(await ask(["machine", "ls"])).machines;
        if (!Array.isArray(list)) throw new Error("Couldn't read the machines.");
        this.list = list.filter((m) => !m.temporary);
        this.error = null;
        // Back in herdr-core (added again elsewhere, or a removal that failed): on.
        const off = offList();
        const back = Object.keys(off).filter((n) => !this.busy[n] && list.some((m) => m.name === n));
        if (back.length) {
          const next = { ...off };
          for (const n of back) delete next[n];
          setShared(OFF, next);
        }
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      this.loading = false;
      cx.notify();
    });
  }

  turnOff(m, cx) {
    const name = m.name;
    if (this.busy[name]) return;
    this.busy[name] = "off";
    delete this.failed[name];
    // Kept first: if this closes halfway, the machine can still be turned on.
    setShared(OFF, { ...offList(), [name]: { name, target: m.target, via: Boolean(m.via), session: m.session ?? null, at: Date.now() } });
    cx.notify();
    cx.spawn(async (cx) => {
      // On failure the record stays until load() sees the machine is still there.
      try { await ask(["machine", "rm", name]); } catch (e) { this.failed[name] = String(e?.message ?? e); }
      delete this.busy[name];
      this.load(cx);
      cx.notify();
    });
  }

  turnOn(rec, cx) {
    const name = rec.name;
    if (this.busy[name]) return;
    this.busy[name] = "on";
    delete this.failed[name];
    cx.notify();
    cx.spawn(async (cx) => {
      const args = ["machine", "add"];
      if (rec.via) args.push("--via", rec.target);
      else args.push(rec.target);
      args.push("--name", name);
      if (rec.session) args.push("--session", rec.session);
      try {
        await ask(args);
        const next = { ...offList() };
        delete next[name];
        setShared(OFF, next);
      } catch (e) {
        this.failed[name] = String(e?.message ?? e);
      }
      delete this.busy[name];
      this.load(cx);
      cx.notify();
    });
  }

  toggle(t, id, on, onClick) {
    return div().id(id).w(32).h(18).p(2).flex_none().flex().rounded(9).cursor_pointer()
      .bg(on ? t.accent : t.hover)
      .when(on, (el) => el.justify_end())
      .on_click(onClick)
      .child(div().size(14).rounded(7).bg(on ? t.accent_foreground : t.muted));
  }

  row(t, { name, machine, rec }) {
    const busy = this.busy[name];
    const on = Boolean(machine) && busy !== "off";
    const state = busy === "off" ? "Turning off…" : busy === "on" ? "Turning on…"
      : machine ? String(machine.state ?? "unknown").replace(/[_-]/g, " ") : "off";
    const dot = !machine ? t.dim : machine.state === "connected" ? t.ansi2 : t.blocked;
    const failed = this.failed[name];
    return v_flex().id(`ms-${name}`).px(8).py(6).gap(3).flex_none().rounded(6)
      .child(h_flex().gap(8).items_center()
        .child(div().relative().flex_none().text_color(machine ? t.muted : t.dim)
          .child(svg(`${ICONS}/server.svg`).size(13))
          .child(div().absolute().right(-3).bottom(-2).size(6).rounded(3).border_1().border_color(t.popover).bg(dot)))
        .child(div().flex_1().min_w(0).truncate().text_color(machine ? t.foreground : t.muted).child(name))
        .when(Boolean(busy), (el) => el.child(svg(`${ICONS}/spinner.svg`).size(11).flex_none().text_color(t.working).spin(900)))
        .child(div().flex_none().text_size(11.5).text_color(t.dim).child(state))
        .child(this.toggle(t, `ms-toggle-${name}`, on, (_e, cx) => {
          if (busy) return;
          if (machine) this.turnOff(machine, cx);
          else this.turnOn(rec, cx);
        })))
      .when(Boolean(failed), (el) => el.child(div().pl(21).text_size(11.5).text_color(t.blocked).child(failed)));
  }

  render() {
    const t = theme();
    const off = offList();
    const byName = new Map();
    for (const m of this.list ?? []) byName.set(m.name, { name: m.name, machine: m, rec: off[m.name] });
    for (const rec of Object.values(off)) if (rec && typeof rec.name === "string" && !byName.has(rec.name)) byName.set(rec.name, { name: rec.name, machine: null, rec });
    const rows = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
    return v_flex().id("machine-switch").w_full().p(4).bg(t.popover).text_size(12.8).text_color(t.foreground)
      .child(div().px(8).pt(4).pb(4).text_size(11).text_color(t.dim).child("Machines"))
      .when(this.list === null && !this.error && !rows.length, (el) => el.child(h_flex().px(8).py(6).gap(8).items_center().text_color(t.dim)
        .child(svg(`${ICONS}/spinner.svg`).size(11).text_color(t.working).spin(900)).child("Reading machines…")))
      .when(this.list !== null && !rows.length, (el) => el.child(div().px(8).py(6).text_color(t.dim).child("No other machines.")))
      .children(rows.map((r) => this.row(t, r)))
      .when(Boolean(this.error), (el) => el.child(div().px(8).py(4).text_size(11.5).text_color(t.blocked).child(this.error)))
      .child(div().h(1).mx(4).my(4).flex_none().bg(t.border))
      .child(div().px(8).pb(4).text_size(11).line_height("15px").text_color(t.dim)
        .child("Off: not connected, so its ssh forwards hold no ports here. Its terminals keep running; its spaces come back when it's on."));
  }
}
