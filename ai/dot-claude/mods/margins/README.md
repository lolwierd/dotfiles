# margins

A Claude Code mod for the desktop app. It draws a quiet, dithered pixel-art scene in the window margins on either side of the chat. Each session gets a different scene, and every scene changes when Claude is waiting on you.

The scenes are still pictures. The app redraws one only when a turn starts or ends, or when a wait starts or ends. Each redraw is a new moment drawn from the real clock and season (IST), so the scene drifts through the day. Light mode draws on paper and dark mode on indigo. The mod uses no animation, no timers and no network.

The pictures below show the scene with a mock chat column in the middle, as it sits in the app.

## Scenes

### Koi (`koi`)

A koi pond seen from above. Six koi swim slow paths between the lily pads: kohaku, sanke, tancho, asagi, yamabuki and chagoi. When Claude waits on you, they gather at the corner by the message box, like koi waiting to be fed.

![Koi by day](images/koi-day.png)
![Koi at night](images/koi-night.png)
![Koi waiting on you](images/koi-waiting.png)

### Fireflies (`fireflies`)

A Western Ghats twig. By day firefly beetles rest on the leaves. At night each one flashes on its own rhythm, so every redraw lights a different few. There are more of them in season, peaking from mid-May to June. When Claude waits on you, they gather on the leaves by the box, and at night all of them light at once.

![Fireflies by day](images/fireflies-day.png)
![Fireflies on a June night, waiting on you](images/fireflies-waiting-night.png)

### Bulbul's nest (`nest`)

A red-vented bulbul's nest in a pot of bougainvillea. The nest follows the session: eggs, then hatchlings after a few turns, then pin feathers and fledglings as the context fills. When Claude waits on you, every chick gapes straight up at you. At night the parent broods.

![Bulbul's nest by day](images/nest-day.png)
![The chicks gaping while Claude waits on you](images/nest-waiting.png)
![The parent brooding at night](images/nest-night.png)

### Puddling (`puddling`)

Six South Indian butterflies on a dry riverbank: blue tiger, common crow, common jezebel, lime butterfly, common emigrant and crimson rose. They bask with wings open in the morning, close them at midday, and roost at night. When Claude waits on you, they gather on the damp patch by the box, the way butterflies really drink from wet ground.

![Puddling in the morning](images/puddling-morning.png)
![Puddling while Claude waits on you](images/puddling-waiting.png)

## Commands

- `/scene` names the scene showing and lists the others.
- `/scene <name>` shows that scene now and pins it for later sessions.
- `/scene next` steps to the next scene.
- `/scene random` unpins, so each session picks a different scene from the last one.

## Install

The mod lives in this dotfiles repo, at `~/.claude/mods/margins`, inside a folder marketplace called `dotfiles-mods`. Your settings are not tracked here, so on a new machine run:

```bash
claude plugin marketplace add ~/.claude/mods
```

```bash
claude plugin install margins@dotfiles-mods
```

Then run `/reload-plugins` in an open session, or start a new one. The plugin is read from this folder, so an edit here goes live after `/reload-plugins`.

## Adding a scene

Each scene is a pure function of the session's state, in `hooks/scenes/<id>/scene.ts`, exporting a `Scene` as defined in `hooks/scenes/contract.ts`. List it in `hooks/scenes/index.ts`, then run:

```bash
claude plugin test ~/.claude/mods/margins
```

That checks every scene's size against the app's 131,072-character limit for one drawing. It also checks that the drawing never animates and that a wait on you changes it.
