import { t } from '#content/locales/locale.ts';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { teamDeathmatchSeats, Deathmatch, deathmatchRoom } from '#game/arena/deathmatch.ts';
import './arena.css';
import type { FieldRenderHost } from '../../platform/browser/rendering/field-stage.ts';
import { joinArenaRoom, type ArenaRoomFailure } from '../../platform/photon/arena/arena-room.ts';
import { element, uiButton } from '../../ui/elements.ts';
import type { FieldScenario } from './field-combat-mode.ts';
import { FieldLaunchError } from './field-picker.ts';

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
  return {
    title: () => t('teamArena', 'name'),
    configure(panel) {
      panel.className = 'tps-room-setup';
      const actions = element('div', panel);
      actions.className = 'survival-mode-choice';
      const host = uiButton(t('teamArena', 'host'), {
        variant: 'compact',
        action: () => select(true),
      });
      const join = uiButton(t('teamArena', 'join'), {
        variant: 'compact',
        action: () => select(false),
      });
      actions.append(host, join);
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
        host.setAttribute('aria-pressed', String(make));
        join.setAttribute('aria-pressed', String(!make));
        input.readOnly = make;
        input.value = make ? ownCode : joinCode;
        if (!make) input.focus();
      }
      select(true);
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
        hosting,
        entry.hero,
        entry.signal,
        () => entry.status(t('teamArena', 'wait', { code })),
      ).catch((error) => {
        entry.signal.throwIfAborted();
        throw new FieldLaunchError(
          t(
            'teamArena',
            error instanceof Error && error.message === 'partnerLeft'
              ? 'partnerLeft'
              : 'connection',
          ),
        );
      });
      entry.status(t('teamArena', 'loading'));
      await loadHeroes(room.heroes);
      entry.signal.throwIfAborted();
      const game = new Deathmatch(teamDeathmatchSeats(room.heroes));
      let ready = false;
      let ended = false;
      let failure: ArenaRoomFailure | undefined;
      let changed = () => {};
      let draw = () => {};
      return {
        session: game.players[room.slot]!,
        online: { initialHeading: room.slot === 0 ? 0 : Math.PI, release: room.release },
        renderer: (surface, label) => render(surface, entry.signal, label, game, room.slot),
        start(sample) {
          room.play(
            game,
            sample,
            () => {
              if (!ready || ended !== !!game.match.result) {
                ready = true;
                ended = !!game.match.result;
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
            return !ready || ended || !!failure;
          },
          mount(parent, repaint) {
            changed = repaint;
            const board = element('section', parent);
            board.className = 'tps-scoreboard ui-surface';
            board.setAttribute('aria-label', t('teamArena', 'name'));
            element(
              'span',
              board,
              t('teamArena', 'yourTeam', {
                team: t('teamArena', room.slot === 0 ? 'blue' : 'red'),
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
            const back = uiButton(t('teamArena', 'back'), {
              variant: 'compact',
              action: entry.changeHero,
            });
            board.append(back);
            draw = () => {
              const roleName = room.peerPresent
                ? room.host
                  ? t('teamArena', 'owner')
                  : ''
                : t('teamArena', room.slot === 1 ? 'promoted' : 'opponentLeft');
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
                      winner === 'draw' ? 'draw' : winner === room.slot ? 'win' : 'lose',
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
