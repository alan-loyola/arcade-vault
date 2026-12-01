---
name: spec-impl-game
description: Implements an approved spec of a real game exactly like /spec-impl (same phases, same rules), also accepting game-jam specs in specs/game-jam/<game-id>/, and when the last step is done launches, one after the other, the skin-designer agent and then the mobile-porter agent on that game.
disable-model-invocation: true
argument-hint: <NN-juego-id | game-jam/<game-id>/NN-slug>
allowed-tools: Read, Glob, Grep, Edit, Write, AskUserQuestion, Agent, Bash(git status:*), Bash(git branch:*), Bash(git checkout:*), Bash(git log:*), Bash(git diff:*), Bash(git stash:*), Bash(git add:*), Bash(git commit:*), Bash(git show:*), Bash(cat:*), Bash(ls:*), Bash(grep:*)
---

# /spec-impl-game — Implementer of approved game specs + skins + mobile

## Session context

Current repository state:
!`git status --short`

Current branch:
!`git branch --show-current`

Specs available in this folder:
!`ls specs/ 2>/dev/null || echo "The specs/ folder does not exist"`

Game-jam specs:
!`ls specs/game-jam/*/ 2>/dev/null || echo "No specs/game-jam/ folder"`

Workflow config:
!`cat specs/.spec-config.yml 2>/dev/null || echo "No config file — defaults apply: AutoCreateBranch: true, AutoCommitSteps: false"`

Real games already registered:
!`grep -oE '^  [a-z0-9-]+: \{' components/games/registry.ts 2>/dev/null || echo "components/games/registry.ts not found"`

---

This skill is `/spec-impl` for **real games**, plus two follow-up agents. It does not redefine the implementation method: it reuses it.

**`/spec-impl` is the base of this skill.** Its file is `.claude/skills/spec-impl/SKILL.md` (fallback: `.agents/skills/spec-impl/SKILL.md`). If neither exists, tell the user and stop.

Precedence: `/spec-impl` wins on everything (state validation, working tree check, `AutoCreateBranch`, `AutoCommitSteps`, step-by-step rhythm with pauses, ambiguities, out-of-scope requests, never push). This file only adds what is listed below.

Your replies must be in the same language as the user's prompt.

## Phase 0 — Load the base

Read `.claude/skills/spec-impl/SKILL.md` entirely before doing anything else. Do not invoke `/spec-impl` (it cannot be invoked by the model); follow its phases 1–4 yourself, with the session context above and with `$ARGUMENTS` as the received argument.

## Changes to /spec-impl's Phase 1 — Identify the spec

- Search in `specs/` **and** in `specs/game-jam/<game-id>/`. Accept, for game-jam specs, any of: `game-jam/travesia/02-travesia-progresion`, `game-jam/travesia/02`, `travesia/02`, `travesia-02`, or the bare slug `travesia-progresion`.
- If the argument matches more than one file (e.g. `01` exists in `specs/` and in several game-jam folders), list the matches and ask which one. Do not guess.

## Changes to /spec-impl's Phase 2 — Validate

Validate the state exactly as `/spec-impl` does. In addition, after the state is `Aprobado`:

- Confirm the spec is about a **real game**: it creates or modifies a canvas engine in `lib/games/<id>/` and an entry in `REAL_GAMES` (`components/games/registry.ts`). If it does not (e.g. a platform or UI spec), stop and tell the user to use `/spec-impl` instead.
- Determine the **`<game-id>`**: from the file name `NN-juego-<id>.md`, from the game-jam folder `specs/game-jam/<game-id>/`, or from the spec's catalog row / engine path. If it is still ambiguous, ask.

## Changes to /spec-impl's Phase 3 — Branch

- Specs in `specs/`: same branch name as `/spec-impl` (`spec-NN-slug`).
- Game-jam specs: `spec-<game-id>-NN-slug`, so they do not collide with the root specs. Example: `specs/game-jam/travesia/02-travesia-progresion.md` → `spec-travesia-02-travesia-progresion`. If the slug already starts with the game id, keep the whole slug anyway (the example above is the expected result).
- Add a `Game:  <game-id>` line to the `✅ Ready to implement.` block.

## Changes to /spec-impl's Phase 4 — Implement

Implement exactly as `/spec-impl` says: one step at a time, pause and wait for confirmation after every step.

When the **last step** is finished and confirmed, do **not** stop with `/spec-impl`'s final message yet:

1. Check that `<game-id>` is now registered in `components/games/registry.ts`. If it is not, stop and report it: the agents need a playable real game.
2. Go to Phase 5 **without asking** — the user already chose this command to run the agents automatically.

## Phase 5 — Skins, then mobile (sequential, never in parallel)

Tell the user: `Plan implementado. Lanzo skin-designer y, cuando termine, mobile-porter sobre <game-id>.`

### 5a — skin-designer

Launch the `Agent` tool with `subagent_type: "skin-designer"`, in the foreground (wait for its result). Prompt in Spanish, including:

- The game id (`<game-id>`), the spec path and the active branch.
- "Aplica los 3 skins (CLÁSICO, NEÓN, RETRO) a `<game-id>`." If `references/game-with-themes.md` already lists the game (e.g. spec 02/03 of a game jam added new entities), ask it instead to update the existing skins so the new entities have colors in the 3 palettes.
- "No hagas commit. Solo este juego."

If the agent fails, reports a blocker or leaves lint/build errors, **stop**: report it to the user and do not launch mobile-porter.

### 5b — mobile-porter

Only after 5a has finished, launch the `Agent` tool with `subagent_type: "mobile-porter"`, in the foreground. Prompt in Spanish, including:

- Routes to review: **only** `/juegos/<game-id>` and `/juegos/<game-id>/jugar`.
- Check the touch pad of this game against SPEC 10 (`specs/10-controles-tactiles-movil.md`): the game's controls must be playable on mobile.
- The skin selector was just added by skin-designer: it must fit in portrait mobile too.
- "No hagas commit. No toques el motor salvo lo que exija el contrato de SPEC 10."

### 5c — Final summary

Show:

- Files touched by each agent (from their reports and `git status --short`).
- The game's row in `references/game-with-themes.md` and its entry in `references/mobile-audit.md`.
- `/spec-impl`'s final message (verify the acceptance criteria one by one → change the state to `Implementado` → final commit before merging).

Commit only as `/spec-impl`'s `AutoCommitSteps` rule allows for the plan steps. The agents' changes are **never** committed automatically: leave them for the user's review.

## Hard rules

- Everything in `/spec-impl`'s rules still applies. Implement what the spec says, nothing more.
- Never launch the agents before the last step of the plan is done and confirmed.
- Never launch the two agents in parallel: skin-designer first, mobile-porter after it finishes.
- Never launch mobile-porter if skin-designer failed.
- Never push.
