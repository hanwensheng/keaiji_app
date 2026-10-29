import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function loadModule(path, dependencies = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    require: name => {
      if (!(name in dependencies)) throw new Error('Unexpected import: ' + name);
      return dependencies[name];
    },
  });
  return exports;
}

function setup(payload, onQuery = () => {}) {
  return loadModule('./data.ts', {
    '@/api': { unwrapApiResult: result => result.data },
    '@/api/modules': {
      popularDesignApi: {
        findById: async () => ({ data: payload }),
        findPageBySearch: async query => { onQuery(query); return { data: [payload] }; },
      },
    },
    '@/utils/remote-data': loadModule('../../utils/remote-data.ts'),
  });
}

test('新接口详情和列表均使用白模及前后层贴图，不使用材质模型或印刷图', async () => {
  const payload = {
    pkId: '346388894819348482',
    modelLink3d: 'https://example.com/white.glb',
    phoneCaseLink3d: 'https://example.com/material.glb',
    backImg: 'https://example.com/background.png',
    frontImg: 'https://example.com/foreground.png',
    showImg: 'https://example.com/cover.png',
    printImg1: null,
    printImg2: null,
  };
  const api = setup(payload);
  const detail = await api.getHotWorkDetailById(payload.pkId);
  const [item] = await api.listHotWorkItems();
  for (const result of [detail, item]) {
    assert.equal(result.caseModelGlbUri, payload.modelLink3d);
    assert.equal(result.backgroundTextureUri, payload.backImg);
    assert.equal(result.foregroundTextureUri, payload.frontImg);
    assert.equal(result.previewUri, payload.showImg);
  }
});

test('热门作品列表默认每页 20 条，下一页保留分类和分页参数', async () => {
  const queries = [];
  const api = setup({ pkId: 'work' }, query => queries.push(query));
  await api.listHotWorkItems('third');
  await api.listHotWorkItems('third', 2, 20);
  assert.deepEqual(JSON.parse(JSON.stringify(queries)), [
    { pageNum: 1, pageSize: 20, tagId: 'third' },
    { pageNum: 2, pageSize: 20, tagId: 'third' },
  ]);
});

test('旧作品保留模型和封面，printImg1 / printImg2 不会被当成分层贴图', async () => {
  const payload = {
    pkId: 'legacy',
    phoneCaseLink3d: 'https://example.com/authored.glb',
    printImg1: 'https://example.com/print1.png',
    printImg2: 'https://example.com/print2.png',
  };
  const result = await setup(payload).getHotWorkDetailById(payload.pkId);
  assert.equal(result.caseModelGlbUri, payload.phoneCaseLink3d);
  assert.equal(result.previewUri, payload.printImg1);
  assert.equal(result.backgroundTextureUri, undefined);
  assert.equal(result.foregroundTextureUri, undefined);
});

test('详情响应覆盖列表回退素材，确保展示当前作品的模型与双层图片', async () => {
  const payload = { pkId: 'work', modelLink3d: 'new.glb', backImg: 'new-back.png', frontImg: 'new-front.png' };
  const result = await setup(payload).getHotWorkDetailById(payload.pkId, {
    id: payload.pkId,
    caseModelGlbUri: 'old.glb',
    backgroundTextureUri: 'old-back.png',
    foregroundTextureUri: 'old-front.png',
  });
  assert.equal(result.caseModelGlbUri, payload.modelLink3d);
  assert.equal(result.backgroundTextureUri, payload.backImg);
  assert.equal(result.foregroundTextureUri, payload.frontImg);
});
