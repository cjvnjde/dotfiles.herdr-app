# herdr-app

My setup for the [Herdr](https://herdr.dev) desktop app (`herdr-app`): the **cjvnjde** layout,
its mods and `settings.json`. This folder is a module of `~/dotfiles`.

> **For agents:** read this whole file before changing anything here, then read
> `~/.config/herdr-app/AGENTS.md`. That file is Herdr's own manual, and it changes with the version.

## Install

```sh
cd ~/dotfiles && bash setup.sh herdr-app   # 'herdr-app' must be listed in ~/dotfiles/.modules
# or run this module on its own:
bash ~/dotfiles/herdr-app/setup.sh enable
```

Then pick the layout once: `herdr-app do layout.switch '{"name":"cjvnjde"}'` (or press `cmd-shift-l`).

| Command | What it does |
|---|---|
| `setup.sh enable` | links every item below into `~/.config/herdr-app` (an existing file is moved to `<name>.bak`) |
| `setup.sh disable` | removes those links |
| `setup.sh reload [mod \| path ...]` | re-creates the links so the running app picks up edits (see below) |

## How it's linked (and why reload exists)

Herdr owns most of `~/.config/herdr-app`: it rewrites the shipped mods and layouts, `AGENTS.md` and the
`*.d.ts` files on every start, and keeps its state there. So **the folder itself is never linked**.
`setup.sh` links each of our items one by one:

- every folder in `mods/` → `~/.config/herdr-app/mods/<name>`
- every `layouts/*.json|svg|png` and `themes/*.json` → the same path there
- `settings.json`, plus `keys.json` and `programs.json` if they're added here

New mods, layouts and themes are picked up automatically; `setup.sh` never needs editing for them.

**Live reload doesn't see edits behind a symlink.** Herdr's file watcher only notices when a link is
replaced. After editing a file here, run:

```sh
bash ~/dotfiles/herdr-app/setup.sh reload             # everything
bash ~/dotfiles/herdr-app/setup.sh reload space-groups layouts/cjvnjde.json
```

## Where Herdr's documentation is

Every file below is written by Herdr itself, reflects the installed version, and is **never edited or committed**:

| Where | What |
|---|---|
| `~/.config/herdr-app/AGENTS.md` | **the manual**: files, layouts, mods, commands, the `herdr` module, overlays, keys, settings, sharing |
| `~/.config/herdr-app/herdr.d.ts` | the `herdr` module's types: `spaces()`, `agents()`, `run()`, `openOverlay()`, `shared()`, … |
| `~/.config/herdr-app/gpui-kit.d.ts` | UI elements: `div()`, `h_flex()`, styles, `.frames()`, `.loop()`, inputs, lists |
| `herdr-app --skill` / `hc --skill` | manuals for driving the window / herdr-core (terminals, agents, machines) |
| `herdr-app commands` | every app command with its arguments (works without a window) |
| `~/.config/herdr-app/mods/<shipped>/` | Herdr's own mods (`spaces`, `tabs`, `menu`, `agents`, …): the best examples |

Herdr also copies `gpui-kit.d.ts` and `jsconfig.json` into each mod folder, so they show up here
too. They're in `.gitignore`.

## What's here

| Item | Based on | What it does |
|---|---|---|
| `layouts/cjvnjde.json` | `main` | the layout: sidebar (spaces, agents, group dots), tab bar, panes, Files/Changes panel. Uses the mods below in place of the shipped ones |
| `mods/space-groups` | new | **space groups**, as in Zen's spaces: a row of dots at the bottom of the sidebar, one per group (Work, Personal, …); the spaces and agents lists show only the shown group's. Click a dot: that group and the space it showed last. Right-click: rename, color, move left/right, delete (its spaces go to the dot before it). **+** makes one; a new space joins the group you're in. Drag a space onto a dot (or space menu → Move to group…) to move it; a checkout's worktree spaces in the same group go with it (read from shared `space.worktrees`). A dot gets a mark when an agent in that group needs you. Picking a space elsewhere (an agent row, the picker, `space.next`) switches to its group. Commands for `keys.json` and the palette: `space-groups.next`, `.prev`, `.new`, `.delete`. At the row's right end: Machines (opens `machine-switch`; shown once there's another machine) and Settings (the row replaces Herdr's sidebar footer; Add machine is in Settings → Machines). Each computer shows the groups on the machines it shows (see *Space groups on more than one computer*). State and every change to it: `groups.js`, sharing: `share.js`; this mod is its only writer (mods can't import each other's files, so the lists below keep short read-only copies: keep them in step) |
| `mods/spaces-cjvnjde` | `spaces` | the spaces list, only the shown group's (header: its name). All on one machine: no machine header; when that's another machine, its name (and state when away) goes in the list's header, after the group's name. On more than one (machines with no spaces at all count, so you can start one there): a header per machine. A machine that needs a login or a reconnect keeps its header, where those are; one that's just unreachable is left out whole (spaces and header) until it's back. Right-click a machine header (or the machine's name in the list's header): `machine-switch`. Keeps the colors of a turned-off machine's spaces (shared `machines.off`). Dragging a row out of the list sets shared `space-groups.drag` for the dots. Writes shared `space.worktrees` (each main checkout's worktree spaces, from its git looks) so a moved checkout takes its worktrees along |
| `mods/agents-cjvnjde` | `agents` | the agents list, only the shown group's; a header per machine only when they're on more than one. An unreachable machine's agents are left out |
| `mods/menu-cjvnjde` | `menu` | the space right-click menu (opened by `spaces-cjvnjde`): Herdr's items plus **Move to group…** (`space-groups` with `props.move`) |
| `mods/tabs-cjvnjde` | `tabs` | the tab bar; **+** opens `new-menu-cjvnjde`; Files and Changes open the side panel (remembered per space) |
| `mods/machine-switch` | new | **machines on and off**: a switch per machine. Off runs `hc machine rm` after saving what the machine was (target, `--via`, session) in shared `machines.off`, so Herdr doesn't connect to it at all; on runs `hc machine add` with those again. See *Turning a machine off*. Opens as a popup from the footer and from a machine header's right-click, and as a dialog from the palette ("Turn machines on or off"). The only writer of `machines.off` |
| `mods/new-menu-cjvnjde` | `new-menu` | the **+** menu: installed agents only; `HIDDEN` at the top lists keys never shown (`goose` is pressly/goose here, not the agent) |
| `settings.json` | | zoom, sounds, fonts and theme for every layout (the settings screen writes this file too) |

Shared state these mods use (in `~/.config/herdr-app/shared.json`, **not** in this repo):
`space.groups`, `space-groups.drag`, `space.worktrees`, `agents.sort`, `new-menu.agents`, `space.colors`,
`sidebar.width`, `sidebar.collapsed`, `workspace.panels`, `machines.off`. None of it travels between machines, and neither
do panel sizes (`layouts/.state/`), except the space groups, below.

### Space groups on more than one computer

Herdr keeps spaces, their order, tabs and splits in each machine's core, so every screen connected to a
machine sees them. It has no place for groups, so `space-groups` keeps its own file on each machine:
`~/.config/herdr-app/space-groups.json`, with every group (name, color, order) and what's on **that machine**:
the group of each of its own spaces (by their id there) and the groups made on its screen. A screen reads and
writes the files of the machines it shows: this Mac shows its spaces and arch's, so it uses both files; arch's
own screen shows only arch's spaces, so it uses only arch's file and never touches the Mac's assignments.

**Which groups a screen shows:** the groups on the machines it shows. A group is on a machine while that
machine's spaces are in it; a group with no spaces at all is on the machine whose screen made it. So this Mac
shows its own groups and every group with arch spaces; arch shows only groups with arch spaces (or empty ones
made there). A group made here comes to arch when an arch space goes in, and leaves arch when the last one goes
out. A space's group is shown on
every screen that shows the space, so arch can only move its spaces into groups it shows. The same everywhere:
a group's name, color, order, deletion (everywhere), and which group a space is in. The shown group and the
space each group showed last stay per screen, as focus does.

- Every second, a change made here goes out. Other screens' changes come in within 3 s while the window is in
  front, 30 s behind.
- Conflicts: the newest group list wins, and for each space the newest move wins (by the clocks of the
  computers that made them, so keep them in sync, as NTP does). A deleted group is remembered, so its spaces on
  a machine the deleting screen couldn't see still go to the dot before it.
- A new space joins the group you're in on the screen where you made it, and that holds on the other screens too.
- A machine that's away keeps its file; its spaces sync when it's back.
- **An unreachable machine is hidden completely** while Herdr reports its layout `unavailable`: its spaces
  (Herdr still lists the last ones it knew, but they can't be used), its agents, and the dots of groups only
  its spaces are in. Every assignment is kept, so it all comes back as it was. A machine that needs a login or
  a reconnect keeps its header in the spaces list, where those are. The same goes for a machine that's turned
  off (see *Turning a machine off*).
- Both computers need this version of `mods/space-groups` (pull the dotfiles there and `setup.sh reload space-groups`).
  An older copy ignores the files, so its groups stay its own.

### Turning a machine off

Herdr keeps an ssh line open to every machine. That's a plain `ssh <host>`, so it gets every `LocalForward` in
`~/.ssh/config` for that host and holds those ports here. arch's forwards held 127.0.0.1:15000–15100, so
an `ssh arch` of your own couldn't bind them. herdr-core has no setting to disable a machine, so
`machine-switch` turns one **off** by forgetting it (`hc machine rm`), which ends that line and frees its ports,
and turns it **on** by adding it again under the same name (`hc machine add`).

- What it was is saved in shared `machines.off` before it's removed, so it can always be turned back on.
- Its terminals keep running there. Its spaces, tabs and splits live in its core, and its space groups in its
  own file, so they all come back as they were. While it's off, its spaces, agents, header and the dots of groups
  only its spaces are in are gone, as for an unreachable machine (space-groups keeps the assignments of a
  machine it doesn't see). herdr-core no longer lists it, so `groups.js` goes by `machines.off`: a machine
  there still counts as one this screen shows, only away (`away`). Without that, a group made here whose
  spaces are all on it would stay as an empty dot. Its spaces keep their avatar colors.
- Turning on can fail like any `hc machine add`: it needs a login, or its hc is older than this one. The error
  shows under its row; run `hc machine add <target> --name <name>` in a terminal to answer, and the switch
  picks it up.
- A machine added again some other way (Settings → Machines) is taken off the list.
- Only this computer stops connecting. arch's own screen and any other screen are unaffected.

## Changing things (workflow for agents)

1. **Edit the files here**, in `~/dotfiles/herdr-app`, not through `~/.config/herdr-app`. The two
   paths are the same files, but working here keeps git and the right paths in view.
2. **Check every mod you touch**: `herdr-app check ~/.config/herdr-app/mods/<name>`. It loads the
   mod once with no props, so it never runs a popup's other states (`space-groups` with
   `props.menu` or `props.move`). Read those code paths with extra care.
3. **Reload**: `bash ~/dotfiles/herdr-app/setup.sh reload <name>`.
4. **Look**: `herdr-app status` lists errors. An invalid file leaves a `<name>.error` next to it
   (`layout.error`, `settings.error`, …) and the app keeps the last good version.
   `herdr-app shot /path/out.png` saves the window as a PNG; crop it with
   `sips -c <h> <w> --cropOffset <y> <x> in.png --out out.png` (Retina: 2 px per point).
5. Popup and dialog sizes are set **by the caller** (`openOverlay({ width, height })`), not by the mod
   itself. So is a popup's place: it opens at the pointer (pushed back inside the window) unless
   given `at: { x, y }`, its top left in window points. To hang one under a button, take the
   button's `e.bounds` in its `on_mouse_down`.

### Changing a shipped mod or layout

Herdr's own mods and layouts are read-only: they're replaced on every start, and an edited one is moved
aside to `<name>-edited`. To change one:

```sh
herdr-app do mod.clone '{"name":"files","as":"files-cjvnjde"}'   # creates ~/.config/herdr-app/mods/files-cjvnjde
mv ~/.config/herdr-app/mods/files-cjvnjde ~/dotfiles/herdr-app/mods/
bash ~/dotfiles/herdr-app/setup.sh enable                          # links it back
```

Then point `layouts/cjvnjde.json` (or the mod that opens it) at the new name, and `reload`.
Name copies `<name>-cjvnjde`. `mod.clone` already rewrites the clone's own `mods/<name>/` asset paths.
Clones never get Herdr's updates. After a Herdr update, compare a clone with the shipped
`~/.config/herdr-app/mods/<name>/main.js` (its `cloned_from` in `mod.json` says which version) and
carry over what matters.

### Adding a new mod or layout

Create `mods/<name>/main.js` and `mods/<name>/mod.json` here (`{ "place": "none" }` for one that is
only opened as a popup or dialog, or shown by a layout block). Then run `setup.sh enable` and
`herdr-app check`. Use it from the layout (`"content": { "mod": "<name>" }`) or open it with
`openOverlay({ mod: "<name>", ... })`. A new layout goes in `layouts/<name>.json` and needs
`setup.sh enable` too.

### Mod-writing gotchas seen here

- No `setTimeout`, DOM or HTML: use `cx.timer`, `cx.spawn`, `.frames()`, `.loop()` and `.spin()` for animation.
- Never keep a `cx` for later; every callback gets its own.
- `InputState` / `TextareaState` belong in `init`, never in `render`.
- A popup sizes itself to its content, so a `flex_1()` child gets zero height and disappears.
  Give scrolling lists in popups a `max_h(...)` instead (this hid the Run list).
- A `TextareaState`'s `change` event can't be relied on to redraw: don't enable or disable buttons
  from it. Check the value when the button is pressed.
- `exec()` doesn't get mise's PATH. Run through `zsh -ic <cmd>` (the dotfiles'
  `.zshrc` skips its deferred init when `ZSH_EXECUTION_STRING` is set, so mise is on PATH).
- Use `theme()` colors only, so light and dark themes both work.

## Escape hatch

`ctrl-alt-shift-escape` always works: it sets aside the shown layout and `keys.json` and goes back to
`main`. To undo everything: `bash ~/dotfiles/herdr-app/setup.sh disable`.
