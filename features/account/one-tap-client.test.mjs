import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

test('预热结束后才拉起授权页，取消后可再次拉起', async () => {
  let finishCheck;
  let checks = 0;
  let logins = 0;
  const native = {
    checkEnvAvailable: () => ++checks === 1 ? new Promise(resolve => { finishCheck = resolve; }) : Promise.resolve(true),
    accelerateLoginPage: async () => true,
    getCurrentCarrierName: async () => 'unicom',
    login: async config => {
      assert.equal(config.checkBoxIsChecked, true);
      assert.equal(config.checkBoxIsHidden, true);
      assert.equal(config.dialogOffsetY, 24);
      assert.equal(config.privacyThreeName, undefined);
      assert.equal(config.privacyOperatorIndex, 2);
      assert.ok(config.privacyUrl);
      assert.ok(config.privacyTwoUrl);
      if (++logins === 1) throw { code: '700000' };
      return 'access-token';
    },
    quitLoginPage: async () => {},
  };
  const mocks = {
    'react-native': { NativeModules: { AliAuthModern: native }, Platform: { OS: 'android' } },
    '@/constants/legal': { PRIVACY_POLICY_URL: 'https://example.com/privacy' },
    '@/features/account/carrier-auth-agreements': { getCarrierAuthAgreementFromName: () => ({ title: '运营商协议', url: 'https://example.com/carrier' }) },
  };
  const module = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(new URL('./one-tap-client.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(source, { module, exports: module.exports, require: name => mocks[name], process: { env: {} } });
  const client = module.exports;
  const warmup = client.warmUpOneTapLoginPage();
  const carrier = client.resolveCurrentCarrierAuthAgreement();
  const first = client.requestOneTapAccessToken();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(checks, 1);
  assert.equal(logins, 0);
  finishCheck(true);
  await Promise.all([warmup, carrier]);
  await assert.rejects(first, error => error.code === 'cancelled');
  const result = await client.requestOneTapAccessToken();
  assert.equal(result.accessToken, 'access-token');
  assert.equal(logins, 2);
});
