/**
 * @param {{ id: string, name: string }} map
 * @returns {readonly import('@run-and-raid/gate-editor').MapScriptEvent[]}
 */
export function events(map) {
  return [
    {
      id: 'gate-half-health',
      when: ({ battle }) =>
        battle?.objects?.some((gate) => gate.hp > 0 && gate.hp <= gate.maxHp / 2) ?? false,
      action: { kind: 'message', text: map.name + ' · 성문을 집중 공격하세요.' },
    },
  ];
}
