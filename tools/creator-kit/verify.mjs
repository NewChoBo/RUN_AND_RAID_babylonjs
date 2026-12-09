import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { cp, mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { URL } from 'node:url';
import { preview } from 'vite';
import { launch } from '../engine/browser.mjs';

const root = process.cwd();
const artifact = resolve(root, 'output/creator-kit/run-and-raid-gate-editor-0.1.0.tgz');
const folder = await mkdtemp(join(tmpdir(), 'gate-starter-'));
const start = Date.now();
const times = {};
const npm = join(dirname(process.env.npm_execpath), 'npm-cli.js');
function run(args) {
  execFileSync(process.execPath, args, { cwd: folder, stdio: 'inherit' });
}
await cp(resolve(root, 'examples/gate-starter'), folder, { recursive: true });
await cp(artifact, join(folder, 'gate-editor.tgz'));
run([npm, 'install', '--offline', '--no-audit', '--no-fund', './gate-editor.tgz']);
assert.equal(
  await realpath(join(folder, 'node_modules/@run-and-raid/gate-editor')),
  join(await realpath(folder), 'node_modules/@run-and-raid/gate-editor'),
);
times.installed = Date.now() - start;
await writeFile(
  join(folder, 'consumer.mts'),
  "import {openEditor, type MapScriptEvent} from '@run-and-raid/gate-editor';\n" +
    "import {copyEditor} from '@run-and-raid/gate-editor/build';\n" +
    "const events: MapScriptEvent[] = [{id:'test',when:({tick})=>tick===1,action:{kind:'win'}}];\n" +
    "openEditor({library:'{}',storageKey:'maps',events:()=>events,onExit(){}},new AbortController().signal);\n" +
    "void copyEditor('dist');",
);
run([
  resolve(root, 'node_modules/typescript/bin/tsc'),
  '--strict',
  '--noEmit',
  '--module',
  'nodenext',
  '--target',
  'es2022',
  'consumer.mts',
]);
const script = join(folder, 'rules.js');
const text = await readFile(script, 'utf8');
const message = '외부 프로젝트의 성문 신호';
await writeFile(script, text.replace('성문을 집중 공격하세요.', message));
run(['build.mjs']);
const server = await preview({
  configFile: false,
  root: folder,
  preview: { host: '127.0.0.1', port: 0 },
});
const url = server.resolvedUrls.local[0];
const browser = await launch();
const errors = [];
const missed = new Set();
async function openPage() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    const resource = new URL(r.url());
    if (resource.protocol !== 'http:' && resource.protocol !== 'https:') return;
    const invalidAsset =
      resource.pathname.includes('/assets/') && r.headers()['content-type']?.includes('text/html');
    if (resource.origin !== new URL(url).origin || r.status() >= 400 || invalidAsset)
      missed.add(r.status() + ' ' + r.url());
  });
  await page.goto(url);
  await page.getByRole('button', { name: '맵 편집' }).click();
  return page;
}
const editNumber = async (field, value) => {
  await field.fill(value);
  await field.press('Tab');
};
try {
  const page = await openPage();
  const objects = page.getByLabel('장면 오브젝트');
  await objects.selectOption('north-gate');
  await page.getByRole('button', { name: '선택 항목 삭제' }).click();
  await page.getByRole('button', { name: '성문', exact: true }).click();
  await page.getByLabel('맵 편집 화면').press('Enter');
  const gate = await objects.inputValue();
  assert.ok(gate && gate !== 'north-gate');
  await editNumber(page.getByLabel('Z (m)', { exact: true }), '1');
  await page.getByRole('tab', { name: '규칙' }).click();
  await page.getByLabel('플레이 시점').selectOption('third');
  await editNumber(page.getByLabel('승리 목표 점수'), '2');
  await page.getByRole('tab', { name: '이벤트' }).click();
  await page.getByLabel('이벤트 목록').selectOption('breach');
  await page.getByLabel('파괴 대상').selectOption(gate);
  await page.getByLabel('목표물 소속').selectOption('attack');
  await page.getByLabel('실행 동작').selectOption('score');
  await editNumber(page.getByLabel('추가 점수'), '2');
  await page.reload();
  await page.getByRole('button', { name: '맵 편집' }).click();
  await page.setViewportSize({ width: 820, height: 520 });
  await page.getByRole('tab', { name: '규칙' }).click();
  assert.equal(await page.getByLabel('승리 목표 점수').inputValue(), '2');
  await page.getByRole('tab', { name: '장면' }).click();
  await objects.selectOption(gate);
  assert.equal(Number(await page.getByLabel('Z (m)', { exact: true }).inputValue()), 1);
  await page.getByRole('button', { name: '로비로' }).click();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: '맵 파일 저장' }).click();
  await (await file).saveAs(join(folder, 'project.json'));
  const saved = JSON.parse(await readFile(join(folder, 'project.json'), 'utf8')).maps[0];
  assert.equal(saved.scenario.target, 2);
  assert.equal(saved.pieces.find((p) => p.id === gate)?.side, 'attack');
  assert.deepEqual(
    saved.scenario.events.find((e) => e.id === 'breach'),
    {
      id: 'breach',
      when: { kind: 'destroyed', object: gate },
      action: { kind: 'score', points: 2 },
    },
  );
  await page.close();
  times.edited = Date.now() - start;
  run(['build.mjs']);
  // A new browser context reads the exported file from the site with no earlier draft.
  const built = await openPage();
  await built.getByRole('button', { name: '플레이 테스트' }).click();
  await built.getByRole('button', { name: '롱샷' }).click();
  await built.locator('.survival-field-toolbar [aria-controls="game-settings"]').click();
  await built.getByRole('tab', { name: '그래픽' }).click();
  const renderer = built.locator('#settings-renderer');
  assert.equal(await renderer.inputValue(), 'babylon');
  await renderer.selectOption('three');
  await built.waitForFunction(() => {
    const select = globalThis.document.querySelector('#settings-renderer');
    return select?.value === 'three' && !select.disabled;
  });
  await built.locator('#game-settings .ui-dialog-header button').click();
  await built.locator('.tps-enter').click();
  const hud = built.locator('.map-trial-status output');
  assert.ok(!(await hud.innerText()).includes(message));
  await built.keyboard.down('w');
  await built.waitForTimeout(200);
  await built.keyboard.up('w');
  let triggeredAt;
  for (let i = 0; i < 240 && !(await hud.innerText()).includes('승리'); i++) {
    await built.keyboard.press('f');
    await built.waitForTimeout(140);
    const label = await hud.innerText();
    if (triggeredAt === undefined && label.includes(message))
      triggeredAt = Number(label.match(/성문 (\d+)\/60/)?.[1]);
  }
  const status = await hud.innerText();
  assert.match(status, /승리/);
  assert.match(status, /2 \/ 2/);
  assert.ok(status.includes(message));
  assert.ok(triggeredAt > 0 && triggeredAt <= 30);
  const out = resolve(root, 'output/creator-kit');
  await mkdir(out, { recursive: true });
  await built.screenshot({ path: join(out, 'starter-win.png') });
  times.won = Date.now() - start;
  await built.locator('.survival-field-toolbar').getByRole('button', { name: '편집기로' }).click();
  await built.getByRole('button', { name: '로비로' }).click();
  assert.equal(await built.locator('#game-settings').count(), 0);
  assert.deepEqual(errors, []);
  assert.deepEqual([...missed], []);
  const report = {
    folder,
    timesMs: times,
    gate,
    triggeredAt,
    status,
    renderers: ['babylon', 'three'],
  };
  await writeFile(join(out, 'starter-result.json'), JSON.stringify(report, null, 2));
  console.log(report);
} finally {
  await browser.close();
  await server.close();
}
