import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_URL, APP_LINKS } from '../src/share.js';
import { qrMatrix, qrPath } from '../src/qr.js';

test('both QR codes of the application fit and hold the published address', () => {
  assert.equal(APP_LINKS.web, APP_URL);
  assert.equal(decodeURIComponent(APP_LINKS.ios.split('url=')[1]), APP_URL);
  for (const link of Object.values(APP_LINKS)) {
    const code = qrMatrix(link);
    assert.ok(code.size >= 21);
    assert.ok(qrPath(code).startsWith('M0 0h7'));                  // (the finder square of the corner)
  }
});
