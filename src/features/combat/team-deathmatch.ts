import { characterFace } from '#content/characters/catalogs/character-assets.ts';
import { t } from '#content/locales/locale.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import {
  teamDeathmatchSeats,
  courtyardTeamCapacity,
  Deathmatch,
  deathmatchRoom,
} from '#game/arena/deathmatch.ts';
import { createKillCalloutTracker } from '#presentation/combat/hud/kill-callout.ts';
import './arena.css';
import '../../ui/styles/kill-callout.css';
import { mountArenaStandings, mountArenaHistory } from './arena-standings.ts';
import { saveArenaRecord } from '../../platform/browser/storage/arena-history.ts';
import type { FieldLook } from '#presentation/actors/field-look.ts';
import type { FieldRenderHost } from '../../platform/browser/rendering/field-stage.ts';
import { arenaRenderHost } from '../../platform/browser/rendering/arena-renderer.ts';
import { joinArenaRoom, type ArenaRoomFailure } from '../../platform/photon/arena/arena-room.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { createKillCallout } from '../../ui/kill-callout.ts';
import type { FieldCombatMode, FieldScenario } from './field-combat-mode.ts';
import { FieldLaunchError, openFieldPicker } from './field-picker.ts';
import { mountCombatField } from './field-screen.ts';

function roomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(
    crypto.getRandomValues(new Uint8Array(6)),
    (n) => alphabet[n % alphabet.length],
  ).join('');
}

export function deathmatchScenario(
  render: (
    surface: HTMLElement,
    signal: AbortSignal,
    label: string,
    game: Deathmatch,
    slot: number,
  ) => FieldRenderHost,
): FieldScenario {
  let hosting = true;
  let ownCode = roomCode();
  let codeField: HTMLInputElement;
  let joinCode = '';
  // The courtyard and the deployment's simultaneous connection allowance both constrain the menu.
  const configuredLimit = Number(import.meta.env.VITE_ARENA_MAX_TEAM_SIZE);
  const maxTeamSize = Math.min(
    courtyardTeamCapacity,
    Number.isSafeInteger(configuredLimit) && configuredLimit >= 2 ? configuredLimit : 10,
  );
  let teamSize = Math.min(5, maxTeamSize);
  return {
    title: () => t('teamArena', 'name'),
    configure(panel) {
      panel.className = 'tps-room-setup';
      const actions = element('div', panel);
      actions.className = 'field-mode-choice';
      const host = uiButton(t('teamArena', 'host'), {
        variant: 'compact',
        action: () => select(true),
      });
      const join = uiButton(t('teamArena', 'join'), {
        variant: 'compact',
        action: () => select(false),
      });
      actions.append(host, join);
      const sizeLabel = element('label', panel, t('teamArena', 'format'));
      const formats = element('select', sizeLabel);
      formats.className = 'ui-field';
      for (let size = 2; size <= maxTeamSize; size++) {
        const option = element('option', formats, t('teamArena', 'versus', { size }));
        option.value = String(size);
      }
      formats.value = String(teamSize);
      formats.addEventListener('change', () => {
        teamSize = Number(formats.value);
      });
      const label = element('label', panel, t('teamArena', 'code'));
      const input = element('input', label);
      codeField = input;
      input.className = 'ui-field';
      input.size = input.maxLength = 6;
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.autocapitalize = 'characters';
      input.addEventListener('input', () => {
        joinCode = input.value = input.value.toUpperCase();
      });
      function select(make: boolean) {
        hosting = make;
        sizeLabel.hidden = !make;
        host.setAttribute('aria-pressed', String(make));
        join.setAttribute('aria-pressed', String(!make));
        input.readOnly = make;
        input.value = make ? ownCode : joinCode;
        if (!make) input.focus();
      }
      select(true);
      mountArenaHistory(panel);
      element('p', panel, t('teamArena', 'info'));
    },
    async open(entry) {
      const code = hosting ? ownCode : joinCode.trim();
      if (!/^[A-Z0-9]{6}$/.test(code)) throw new FieldLaunchError(t('teamArena', 'badCode'));
      const appId = import.meta.env.VITE_PHOTON_APP_ID;
      if (!appId) throw new FieldLaunchError(t('teamArena', 'noService'));
      if (hosting)
        entry.signal.addEventListener(
          'abort',
          () => {
            ownCode = roomCode();
            codeField.value = ownCode;
          },
          { once: true },
        );
      const room = await joinArenaRoom(
        appId,
        deathmatchRoom,
        code,
        hosting ? teamSize * 2 : undefined,
        entry.hero,
        entry.signal,
        (joined, total) => entry.status(t('teamArena', 'wait', { code, joined, total })),
      ).catch((error) => {
        entry.signal.throwIfAborted();
        throw new FieldLaunchError(
          t(
            'teamArena',
            error instanceof Error && error.message === 'serviceFull'
              ? 'serviceFull'
              : 'connection',
          ),
        );
      });
      entry.status(t('teamArena', 'loading'));
      await loadHeroes(room.heroes);
      entry.signal.throwIfAborted();
      const seats = teamDeathmatchSeats(room.heroes);
      const player = seats[room.slot]!;
      const game = new Deathmatch(seats);
      let ready = false;
      let ended = false;
      let failure: ArenaRoomFailure | undefined;
      let changed = () => {};
      let draw = () => {};
      let standings: ReturnType<typeof mountArenaStandings> | undefined;
      let saveFailed = false;
      return {
        session: game.players[room.slot]!,
        online: { initialHeading: player.facing, release: room.release },
        renderer: (surface, label) => render(surface, entry.signal, label, game, room.slot),
        start(sample) {
          room.play(
            game,
            sample,
            () => {
              if (ready !== room.started || ended !== !!game.match.result) {
                ready = room.started;
                ended = !!game.match.result;
                if (game.match.result) {
                  try {
                    saveArenaRecord({
                      endedAt: Date.now(),
                      ownSlot: room.slot,
                      winner: game.match.result.winner,
                      scores: [game.scores.get(0)!, game.scores.get(1)!],
                      players: game.readStandings(),
                    });
                  } catch {
                    saveFailed = true;
                  }
                }
                changed();
              }
            },
            (reason) => {
              if (game.match.result) return;
              failure = reason;
              changed();
            },
          );
        },
        ticked() {},
        progress: {
          get blocked() {
            return !ready || ended || !!failure || !!standings?.showing;
          },
          standings: () => standings?.open(),
          mount(parent, repaint) {
            changed = repaint;
            const board = element('section', parent);
            board.className = 'tps-scoreboard ui-surface';
            board.setAttribute('aria-label', t('teamArena', 'name'));
            element(
              'span',
              board,
              t('teamArena', 'yourTeam', {
                team: t('teamArena', player.team === 0 ? 'blue' : 'red'),
              }),
            ).className = 'tps-team';
            const role = element('span', board);
            role.className = 'tps-room-role';
            role.setAttribute('role', 'status');
            const score = element('strong', board);
            score.className = 'tps-match-score';
            const clock = element('span', board);
            clock.className = 'tps-match-clock';
            const state = element('strong', board);
            state.className = 'tps-match-state';
            state.setAttribute('role', 'status');
            standings = mountArenaStandings(
              parent,
              board,
              game.match.combatants,
              room.slot,
              repaint,
            );
            const saveStatus = element('small', board, t('teamArena', 'saveFailed'));
            saveStatus.hidden = true;
            const back = uiButton(t('teamArena', 'back'), {
              variant: 'compact',
              action: entry.changeHero,
            });
            board.append(back);
            const killCallout = createKillCallout<HeroId>(parent, {
              renderPortrait(slot, hero) {
                const face = element('img', slot);
                face.alt = '';
                face.src = characterFace(hero);
              },
            });
            const calloutTracker = createKillCalloutTracker();
            draw = () => {
              standings?.paint();
              const step = calloutTracker.update(game.match, room.slot);
              const active = step.active;
              const victimHero = active ? game.match.combatants[active.victim]?.hero : undefined;
              killCallout.show(
                active && victimHero
                  ? {
                      id: active.id,
                      kind: active.kind,
                      count: active.count,
                      victim: victimHero,
                      victimName: t('combat', victimHero),
                      leaving: active.leaving,
                      announce: step.triggered?.id === active.id,
                    }
                  : null,
              );
              saveStatus.hidden = !saveFailed;
              const count = t('teamArena', 'online', { online: room.online, total: seats.length });
              const roleName = room.host
                ? t('teamArena', room.promoted ? 'promoted' : 'owner') + ' · ' + count
                : count;
              if (role.textContent !== roleName) role.textContent = roleName;
              role.hidden = !roleName;
              const total = t('teamArena', 'score', {
                blue: game.scores.get(0)!,
                red: game.scores.get(1)!,
              });
              if (score.textContent !== total) score.textContent = total;
              const seconds = Math.ceil(
                (game.rules.timeLimitTicks - game.match.tick) / game.match.tickRate,
              );
              const remaining = t('teamArena', 'time', { time: seconds });
              if (clock.textContent !== remaining) clock.textContent = remaining;
              const winner = game.match.result?.winner;
              const message = failure
                ? t('teamArena', failure)
                : winner !== undefined
                  ? t(
                      'teamArena',
                      winner === 'draw' ? 'draw' : winner === player.team ? 'win' : 'lose',
                    )
                  : ready
                    ? ''
                    : t('teamArena', 'loading');
              if (state.textContent !== message) state.textContent = message;
              state.hidden = !message;
              back.hidden = !(failure || ended);
            };
          },
          paint: () => draw(),
        },
      };
    },
  };
}

/** A way to see and control the deathmatch. A mode that has one passes its controls and camera. */
export interface DeathmatchView {
  label(): string;
  instructions(): string;
  combat: FieldCombatMode;
  /** The camera for a fresh match, given the hero's starting heading. */
  look(): (yaw: number) => FieldLook;
}

/**
 * The team deathmatch screen: view, room and hero. The quarter view stays listed but closed until
 * the arena takes cursor-aimed basic attacks; the arena steps only direct basic attacks.
 */
export function openTeamDeathmatch(
  signal: AbortSignal,
  exit: () => void,
  views: readonly [DeathmatchView, ...DeathmatchView[]],
) {
  openFieldPicker(signal, exit, t('teamArena', 'name'), (menu) => {
    let view = views[0];
    const scenario = deathmatchScenario((surface, signal, label, game, slot) =>
      arenaRenderHost(surface, signal, label, game, slot, view.look()),
    );
    const group = element('div', menu);
    group.className = 'field-mode-choice';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', t('teamArena', 'view'));
    const help = element('p', menu);
    help.className = 'field-mode-info';
    const choices = views.map((option) => {
      const button = uiButton(option.label(), { variant: 'compact', action: () => choose(option) });
      group.append(button);
      return { option, button };
    });
    const quarter = uiButton(t('teamArena', 'viewQuarter'), { variant: 'compact', disabled: true });
    quarter.setAttribute('aria-describedby', 'deathmatch-quarter-pending');
    group.append(quarter);
    const pending = element('p', menu, t('teamArena', 'quarterPending'));
    pending.id = 'deathmatch-quarter-pending';
    pending.className = 'field-mode-info';
    function choose(option: DeathmatchView) {
      view = option;
      help.textContent = option.instructions() + ' ' + t('teamArena', 'localEsc');
      for (const { option: own, button } of choices)
        button.setAttribute('aria-pressed', String(own === option));
    }
    choose(view);
    const panel = element('section', menu);
    scenario.configure!(panel);
    return async (entry) => {
      const chosen = view;
      const encounter = await scenario.open(entry, undefined, chosen.combat.attacks);
      entry.signal.throwIfAborted();
      return mountCombatField(entry, exit, encounter, chosen.combat);
    };
  });
}
