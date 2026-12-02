import { originalCooldownSeconds, reducedSkillCooldown } from '#content/combat/hero-cooldowns.ts';
import { raidDisplaySkillCooldown } from '#content/raid/balance/hero-display.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import type { TranslationKey } from '#content/locales/resources.ts';
import { battleOutfit, outfitName } from '#content/characters/catalogs/battle-outfits.ts';
import { getLocale, translate } from '#content/locales/locale.ts';
import type { RaidHero } from '#game/raid/heroes/hero-id.ts';
import { bonusText } from '#content/raid/draft/equipment.ts';
import {
  draftCatalog,
  draftPreset,
  defaultSkillRanks,
  draftBattleLoadout,
  draftModifiers,
  draftSkinOption,
  effectFor,
  equipmentPages,
  gearIcon,
  hasDraftCatalog,
  maxSkillRank,
  remainingPoints,
  selectableSkins,
  type CatalogHero,
  type DraftPreset,
  type GearPage,
  type RaidBattleLoadout,
} from '#content/raid/draft/draft-loadout.ts';
import { officialGuides } from '#content/characters/catalogs/official-guides.ts';
import './draft-loadout.css';
import { setSkillIcon } from '../../combat/skill-icon.ts';
import { uiIcon } from '../../../ui/icons.ts';

const battleSkills = ['Pulse', 'Bolt', 'Field', 'Fury'] as const;
const rankInfoDurationMs = 4500;

function selectField(label: TranslationKey<'ui'>, className: string) {
  const row = document.createElement('label');
  row.className = className;
  const name = document.createElement('span');
  name.textContent = translate('ui', label);
  const select = document.createElement('select');
  row.append(name, select);
  return { row, select };
}

export function createDraftLoadout(changePreference: () => void) {
  const skills = document.createElement('section');
  skills.className = 'draft-ranks';
  const header = document.createElement('header');
  const title = document.createElement('strong');
  title.textContent = translate('ui', 'skillAllocation');
  title.title = translate('ui', 'pointsRule');
  const remaining = document.createElement('span');
  remaining.setAttribute('aria-live', 'polite');
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = translate('ui', 'resetRanks');
  header.append(title, remaining);
  const row = document.createElement('div');
  row.className = 'rank-slots';
  const info = document.createElement('output');
  info.className = 'draft-rank-info';
  info.hidden = true;
  let rankInfoTimer: number | undefined;
  function hideRankInfo() {
    window.clearTimeout(rankInfoTimer);
    info.hidden = true;
  }
  skills.append(header, row);
  const settings = document.createElement('section');
  settings.className = 'draft-loadout';
  const { row: appearance, select: art } = selectField('battleSkin', 'draft-appearance');
  const { row: optionRow, select: option } = selectField('draftOption', 'draft-option');
  const { row: equipment, select: gear } = selectField('equippedGear', 'draft-equipment');
  const examples = document.createElement('optgroup');
  examples.label = translate('ui', 'gearExamples');
  for (const key of ['darkKnight', 'kaikenSet'] as const)
    examples.append(new Option(translate('ui', key), key));
  gear.append(new Option(translate('ui', 'empty'), 'empty'), examples);
  const equipped = document.createElement('div');
  equipped.className = 'draft-gear';
  const bonuses = document.createElement('ul');
  bonuses.setAttribute('aria-label', translate('ui', 'gearSummary'));
  const items = document.createElement('div');
  items.className = 'draft-gear-items';
  const gearSlots = Array.from({ length: 4 }, () => {
    const slot = document.createElement('span');
    slot.setAttribute('role', 'img');
    items.append(slot);
    return slot;
  });
  equipped.append(bonuses, items);
  const note = document.createElement('small');
  note.className = 'draft-loadout-notes';
  const previewNote = document.createTextNode('');
  const reference = document.createElement('a');
  reference.append(translate('ui', 'optionReference'), ' ', uiIcon('external'));
  reference.target = '_blank';
  reference.rel = 'noopener noreferrer';
  note.append(previewNote, ' · ', reference);
  settings.append(optionRow, equipped);

  const presets = new Map<CatalogHero, DraftPreset>();
  let selected: CatalogHero | undefined;
  let preset: DraftPreset;
  let isLocked = false;
  const keyFor = (hero: CatalogHero, version = 2) => 'run-and-raid.draft.v' + version + '.' + hero;
  function save() {
    if (!selected) return;
    try {
      localStorage.setItem(keyFor(selected), JSON.stringify(preset));
    } catch {
      /* Session copy remains usable. */
    }
  }
  function read(hero: CatalogHero) {
    const cached = presets.get(hero);
    if (cached) return cached;
    let value;
    try {
      const saved = localStorage.getItem(keyFor(hero));
      value = JSON.parse(saved ?? localStorage.getItem(keyFor(hero, 1)) ?? 'null');
      if (!saved && value && typeof value === 'object') {
        // The v1 screen inserted example equipment and the default option automatically.
        if (
          value.gear ===
          (hero === 'hammer' ? 'darkKnight' : hero === 'kaiken' ? 'kaikenSet' : 'empty')
        )
          delete value.gear;
        if (value.option === draftCatalog[hero].skins[0]?.art) delete value.option;
      }
    } catch {
      /* Use defaults. */
    }
    const result = draftPreset(hero, value);
    presets.set(hero, result);
    return result;
  }
  const slots = Array.from({ length: 5 }, (_, index) => {
    const cell = document.createElement('div');
    const adjustable = index > 0 && index < 4;
    const icon = document.createElement(adjustable ? 'button' : 'div');
    if (icon instanceof HTMLButtonElement) {
      icon.type = 'button';
      icon.onclick = () => explainRank(index - 1);
    } else icon.setAttribute('role', 'img');
    const image = document.createElement('img');
    const level = document.createElement('b');
    icon.className = 'rank-icon';
    icon.append(image, level);
    const step = (delta: number) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ui-icon-button';
      button.append(uiIcon(delta > 0 ? 'plus' : 'minus'));
      button.onclick = () => {
        const i = index - 1;
        const n = preset.ranks[i];
        if (
          n === undefined ||
          n + delta < 1 ||
          n + delta > maxSkillRank ||
          (delta > 0 && !remainingPoints(preset))
        )
          return;
        preset.ranks[i] = n + delta;
        updateRanks();
        explainRank(i);
        save();
        changePreference();
      };
      return button;
    };
    const up = step(1),
      down = step(-1);
    if (adjustable) cell.append(up, icon, down);
    else cell.append(icon);
    row.append(cell);
    return { up, down, icon, image, level };
  });
  row.append(reset);
  function explainRank(i: number) {
    if (!selected) return;
    const rank = preset.ranks[i]!;
    const slot = i as 0 | 1 | 2;
    const name = translate('raid', `${selected}${battleSkills[slot]}`);
    const seconds = originalCooldownSeconds(selected, slot, rank);
    const choices = draftBattleLoadout(selected, preset);
    const battle =
      reducedSkillCooldown(
        raidDisplaySkillCooldown(selected, slot, choices),
        draftModifiers(selected, choices),
      ) / RAID_HZ;
    window.clearTimeout(rankInfoTimer);
    info.hidden = false;
    info.textContent =
      translate('ui', 'rankValue', { skill: name, n: rank }) +
      (seconds === undefined ? '' : ' · ' + translate('ui', 'originalCooldown', { seconds })) +
      ' · ' +
      translate('ui', 'battleCooldown', {
        seconds: Number(battle.toFixed(2)),
      });
    rankInfoTimer = window.setTimeout(hideRankInfo, rankInfoDurationMs);
  }
  function updateRanks() {
    const left = remainingPoints(preset);
    remaining.textContent = translate('ui', 'pointsLeft', { n: left });
    reset.disabled = isLocked || left === 3;
    for (let i = 0; i < 3; i++) {
      const slot = slots[i + 1]!;
      slot.level.textContent = String(preset.ranks[i]);
      slot.up.disabled = isLocked || !left || preset.ranks[i] === maxSkillRank;
      slot.down.disabled = isLocked || preset.ranks[i] === 1;
      slot.icon.setAttribute(
        'aria-label',
        translate('ui', 'rankValue', { skill: slot.icon.title, n: preset.ranks[i]! }),
      );
    }
  }
  reset.onclick = () => {
    hideRankInfo();
    preset.ranks = defaultSkillRanks();
    updateRanks();
    save();
    changePreference();
  };
  function updateGear() {
    bonuses.replaceChildren();
    const page = equipmentPages[preset.gear];
    for (const [index, slot] of gearSlots.entries()) {
      slot.replaceChildren();
      const piece = page[index];
      if (!piece) {
        slot.title = translate('ui', 'emptyGearSlot');
        slot.setAttribute('aria-label', slot.title);
        continue;
      }
      const image = document.createElement('img');
      image.alt = '';
      image.src = gearIcon(piece.item);
      slot.append(image);
      const lines = piece.stats.map((bonus) => {
        const [stat, value] = bonusText(bonus);
        return (
          translate('ui', stat) +
          ' ' +
          value +
          (bonus[0] === 'regenPercent' ? ' ? ' + translate('ui', 'draftSourceOnly') : '')
        );
      });
      slot.title = translate('ui', piece.item) + ' · ' + lines.join(', ');
      slot.setAttribute('aria-label', slot.title);
      for (const line of lines) {
        const li = document.createElement('li');
        li.textContent = line;
        bonuses.append(li);
      }
    }
  }
  art.onchange = () => {
    if (!selected) return;
    const skin = battleOutfit(selected, art.value)?.skinInfo;
    if (!skin) return;
    preset.art = skin.art;
    save();
    changePreference();
  };
  option.onchange = () => {
    preset.option = option.value;
    save();
    changePreference();
  };
  gear.onchange = () => {
    preset.gear = gear.value as GearPage;
    updateGear();
    save();
    changePreference();
  };
  return {
    skills,
    settings,
    appearance,
    gear: equipment,
    notes: note,
    rankInfo: info,
    outfit: () => (selected ? art.value || undefined : undefined),
    rageLoadout: () => (selected ? draftBattleLoadout(selected, preset) : undefined),
    show(hero: RaidHero, locked: boolean, seatOutfit?: string, seatLoadout?: RaidBattleLoadout) {
      const active = hasDraftCatalog(hero);
      for (const part of [skills, settings, appearance, equipment, note]) part.hidden = !active;
      if (!active) {
        hideRankInfo();
        selected = undefined;
        return;
      }
      art.disabled = locked;
      if (selected === hero && locked === isLocked) {
        if (locked) art.value = battleOutfit(hero, seatOutfit)?.id ?? hero + '/default';
        return;
      }
      selected = hero;
      isLocked = locked;
      preset = read(hero);
      // A timeout can assign an unpreviewed runner, with the loadout selected by the authority.
      if (locked) {
        const ranks = seatLoadout?.ranks ?? defaultSkillRanks();
        preset = draftPreset(hero, {
          ...preset,
          ranks: [...ranks],
          gear: seatLoadout?.gear,
          option: draftSkinOption(hero, seatLoadout?.skinOption)?.art,
        });
      }
      previewNote.data = translate('ui', 'draftPreview');
      hideRankInfo();
      reference.href = 'https://cafe.naver.com/runandraid/' + draftCatalog[hero].article;
      slots.forEach(({ up, down, icon, image }, i) => {
        const suffix = battleSkills[i - 1];
        const name = suffix
          ? translate('raid', `${hero}${suffix}`)
          : translate('ui', 'passiveSlot');
        icon.title =
          i === 0 && getLocale() === 'ko'
            ? name + ' · ' + officialGuides[hero]!.passive
            : i === 4
              ? translate('ui', 'ultimateSlot') + ' · ' + name
              : name;
        icon.setAttribute('aria-label', icon.title);
        up.setAttribute('aria-label', translate('ui', 'rankUp', { skill: name }));
        down.setAttribute('aria-label', translate('ui', 'rankDown', { skill: name }));
        up.title = translate('ui', 'rankUp', { skill: name });
        down.title = translate('ui', 'rankDown', { skill: name });
        setSkillIcon(image, hero, i);
      });
      updateRanks();
      art.replaceChildren();
      option.replaceChildren(new Option(translate('ui', 'noDraftOption'), ''));
      for (const skin of selectableSkins(hero)) {
        const effect = effectFor(skin.effect);
        const outfit = battleOutfit(hero, hero + '/' + skin.modelSkin)!;
        const name = outfitName(outfit, getLocale());
        art.add(
          new Option(
            outfit.clips.length ? name : name + ' · ' + translate('ui', 'missingMotion'),
            outfit.id,
          ),
        );
        if (effect)
          option.add(
            new Option(`${translate('ui', effect[0])} ${effect[1]}\u2003(${name})`, skin.art),
          );
      }
      option.disabled = locked || option.length < 2;
      gear.disabled = locked;
      const saved = selectableSkins(hero).find((s) => s.art === preset.art);
      art.value = locked
        ? (battleOutfit(hero, seatOutfit)?.id ?? hero + '/default')
        : hero + '/' + (saved?.modelSkin ?? 'default');
      option.value = preset.option;
      gear.value = preset.gear;
      updateGear();
    },
  };
}
