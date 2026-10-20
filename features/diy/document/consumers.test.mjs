/** 执行生产消费者函数；上传、文件和存储为受控边界，不触发真实订单或支付。 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { loadDiyModule } from '../../../components/screens/craft/diy/workspace/test-utils/diy-modules.mjs';
const { resolveDiyOrderUploads } = loadDiyModule('@/features/order/print-image-upload');

function functions(path, names, dependencies = {}) {
  const source = ts.createSourceFile(path, readFileSync(new URL(path, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  const nodes = source.statements.filter(node => ts.isFunctionDeclaration(node) && names.includes(node.name?.text));
  assert.equal(nodes.length, names.length, '生产消费者函数必须全部存在');
  const body = nodes.map(node => node.getText(source)).join(String.fromCharCode(10));
  const code = ts.transpileModule(body + ';exports.api = { ' + names.join(', ') + ' };', {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, ...dependencies });
  return exports.api;
}

function draft(mode, ring) {
  return {
    draftId: 'consumer', updatedAt: 'before',
    product: { craftMode: mode, materialVariantKey: ring ? 'mag-safe' : 'normal', caseKnifeImageUri: 'https://knife', caseKnifeRingImageUri: 'https://knife-ring' },
    exports: { renderedPreviewUri: 'preview', printImg1Uri: 'design-1', printImg2Uri: mode === 'dual' ? 'design-2' : undefined, factoryCompositeImg1Uri: 'factory-1', factoryCompositeImg2Uri: mode === 'dual' ? 'factory-2' : undefined },
    summary: {},
  };
}

for (const mode of ['single', 'dual']) for (const ring of [false, true]) {
  test(mode + (ring ? ' 磁环' : ' 裸壳') + '：订单消费设计图并保留设计签名', async () => {
    const current = draft(mode, ring);
    const uploads = [];
    const saves = [];
    const api = functions('../../order/repository.ts', ['resolveOrderPrintImages', 'resolveDraftCraftMode', 'createOrderDesignSignature'], {
      resolveDiyOrderUploads,
      getCurrentAccountStorageScope: async () => 'user-test',
      loadDiyDraft: async () => current,
      updatePersistedDiyDraft: async (_, update) => { const value = await update(current); saves.push(value); return value; },
      uploadImageToRemote: async input => { uploads.push(input); return { showUrl: 'https://uploaded/' + input.uri }; },
      toRemoteImageUri: uri => uri?.startsWith('https://') ? uri : undefined,
      saveDiyDraft: async value => { saves.push(value); return value; },
    });
    const before = api.createOrderDesignSignature(current);
    const result = await api.resolveOrderPrintImages(current, {});
    assert.equal(result.previewUri, 'https://uploaded/preview');
    assert.equal(result.printImg1, 'https://uploaded/design-1');
    assert.equal(result.printImg2, mode === 'dual' ? 'https://uploaded/design-2' : undefined);
    assert.deepEqual(uploads.map(item => item.uri), mode === 'dual' ? ['preview', 'design-1', 'design-2'] : ['preview', 'design-1']);
    assert.equal(current.exports.printImg1RemoteUri, result.printImg1);
    assert.equal(current.printImg1RemoteUri, undefined);
    assert.equal(saves.length, mode === 'dual' ? 3 : 2);
    assert.equal(api.createOrderDesignSignature(current), before);
  });
}

test('工厂合成状态只更新 exports，保留预览与印刷图；双层缺前景仍拒绝', async () => {
  const current = draft('dual', true);
  let saved;
  const api = functions('../../factory-composite/index.ts', ['updateDraftFactoryCompositeState', 'resolveRequiredDesignImages', 'hasRingSelection'], {
    loadDiyDraft: async () => current,
    saveDiyDraft: async value => { saved = value; return value; },
  });
  await api.updateDraftFactoryCompositeState(current.draftId, { factoryCompositeStatus: 'failed', factoryCompositeError: '测试失败', factoryCompositeImg1Uri: undefined });
  assert.equal(saved.exports.renderedPreviewUri, 'preview');
  assert.equal(saved.exports.printImg1Uri, 'design-1');
  assert.equal(saved.exports.factoryCompositeStatus, 'failed');
  assert.equal(saved.exports.factoryCompositeImg1Uri, undefined);
  assert.equal(saved.factoryCompositeStatus, undefined);
  assert.equal(api.hasRingSelection(saved), true);
  assert.equal(api.resolveRequiredDesignImages(saved).printImg2Uri, 'design-2');
  saved.exports.printImg2Uri = undefined;
  assert.throws(() => api.resolveRequiredDesignImages(saved), /双层工艺/);
});
