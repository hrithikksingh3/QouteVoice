const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.resolve(__dirname, '../../apps/web/lib/kdf.ts'), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const sandbox = { exports: {}, crypto: globalThis.crypto, TextEncoder, btoa, String, Uint8Array };
vm.runInNewContext(js, sandbox);
const { deriveAuthKey, KDF_ITERATIONS } = sandbox.exports;

test('uses the OWASP-recommended iteration count', () => assert.equal(KDF_ITERATIONS, 600000));

test('matches the vector asserted by the Worker test-suite (keeps both sides in sync)', async () => {
  assert.equal(await deriveAuthKey(' Asha@Example.com ', 'correct horse battery', 1000), 'pGEN8wppeXsuQ48leAOU9LTTu4jdqpnVN5QTRHwDVGU');
});

test('is bound to the normalised email and never echoes the password', async () => {
  const a = await deriveAuthKey('A@x.com', 'a long secret phrase', 1000);
  assert.equal(a, await deriveAuthKey(' a@X.COM ', 'a long secret phrase', 1000));
  assert.notEqual(a, await deriveAuthKey('b@x.com', 'a long secret phrase', 1000));
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(!a.includes('secret'));
});
