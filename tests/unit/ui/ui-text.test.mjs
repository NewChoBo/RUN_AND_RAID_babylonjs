import assert from 'node:assert/strict';
import test from 'node:test';
import { getLocale, setLocale } from '../../../src/content/locales/locale.ts';
import { provideUiText, uiText } from '../../../src/ui/text.ts';
import { installUiText } from '../../../src/app/ui-text.ts';

test('the shared UI reads no locale and speaks English until the app gives it words', (t) => {
  const original = uiText();
  t.after(() => provideUiText(original));
  assert.equal(uiText().close, 'Close');
  assert.equal(uiText().aim.ground, 'Point');
  assert.equal(uiText().jetHeld(40), 'Hold to fly · Jet fuel 40%');
  assert.equal(uiText().killTitle('kill', 6), '6x Kill!');
  assert.equal(uiText().killAnnouncement('assist', 'Assist', 'Kaiken'), 'Assist · Kaiken');

  const locale = getLocale();
  t.after(() => setLocale(locale));
  installUiText();
  setLocale('ko');
  assert.equal(uiText().close, '닫기');
  assert.equal(uiText().killTitle('kill', 2), '더블 킬!');
  setLocale('en');
  assert.equal(uiText().close, 'Close', 'the installed words follow the current language');
});
