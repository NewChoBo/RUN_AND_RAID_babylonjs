import assert from 'node:assert/strict';
import test from 'node:test';
import { PhotonSession, photonAppId } from '../../../src/platform/photon/photon-session.ts';

test('closing while WASM initializes cancels the connection and room entry', async () => {
  const session = new PhotonSession();
  const calls = [];
  const open = () =>
    session.open(
      'unused',
      'unused',
      () => calls.push('bind'),
      () => calls.push('enter'),
    );
  const loading = open();
  session.close();
  await loading;
  await open();
  session.close();
  assert.deepEqual(calls, []);
});

test('the App ID drops a byte order mark and surrounding blanks from the build variable', () => {
  const id = '9065ec27-01fc-4c6c-9878-62119227c2c2';
  assert.equal(photonAppId('\uFEFF' + id + '\r\n'), id);
  assert.equal(photonAppId(' ' + id), id);
  assert.equal(photonAppId(id), id);
});
