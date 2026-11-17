import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function loadFunction(file, name, context = {}) {
  const source = ts.createSourceFile(file.pathname, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const declaration = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
  const code = ts.transpileModule(declaration.getText(source).replace('export ', ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return vm.runInNewContext(code + '\n' + name, context);
}

const repository = new URL('./repository.ts', import.meta.url);
const normalizeRemoteHttpUrl = loadFunction(new URL('../../utils/remote-data.ts', import.meta.url), 'normalizeRemoteHttpUrl');
const resolveOrderShowModel = loadFunction(repository, 'resolveOrderShowModel', { normalizeRemoteHttpUrl });
const selectedModel = 'https://example.com/selected-color.glb';
const oldModel = 'https://example.com/old-model.glb';

test('下单按选中颜色 ID 取模型，覆盖旧机型字段且不取第一个颜色', async () => {
  const draft = { product: { activeColorVariantId: 'selected', caseModelGlbUri: oldModel,
    colorVariants: [{ id: 'first', modelGlbUri: oldModel }, { id: 'selected', modelGlbUri: selectedModel }] } };
  assert.equal(await resolveOrderShowModel({ product: { showModelUri: oldModel } }, draft), selectedModel);
});

test('无颜色模型的旧草稿沿用当前模型；空地址不会阻断有效地址兜底', async () => {
  assert.equal(await resolveOrderShowModel({ product: {} }, { product: { caseModelGlbUri: oldModel } }), oldModel);
  assert.equal(await resolveOrderShowModel({ product: { showModelUri: oldModel } }, { product: {
    activeColorVariantId: 'selected', caseModelGlbUri: ' ',
    colorVariants: [{ id: 'selected', modelGlbUri: 'file:///cache/model.glb' }],
  } }), oldModel);
});

test('历史订单优先复用 showModel 快照；所有模型都缺失时返回空值', async () => {
  assert.equal(await resolveOrderShowModel({ product: { showModelUri: selectedModel, caseModelGlbUri: oldModel } }, null), selectedModel);
  assert.equal(await resolveOrderShowModel({ product: { caseModelGlbUri: oldModel } }, null), oldModel);
  assert.equal(await resolveOrderShowModel({ product: {} }, { product: {} }), undefined);
});

for (const hasModel of [true, false]) {
  test(`订单保存请求和本地快照保持一致：${hasModel ? '选中颜色模型' : '无模型也可下单'}`, async () => {
    const product = { brandId: '1', brandName: '品牌', modelId: '2', modelName: '机型',
      materialId: '3', effectId: '4', effectPrice: 10, materialPrice: 20, isRing: 0,
      ...(hasModel ? { caseModelGlbUri: oldModel, showModelUri: oldModel } : {}) };
    const draft = { draftId: 'draft', product: { ...product, activeColorVariantId: 'selected',
      colorVariants: [{ id: 'selected', modelGlbUri: hasModel ? selectedModel : undefined }] } };
    let request;
    const context = {
      resolveOrderShowModel, normalizeRemoteHttpUrl,
      loadDiyDraft: async () => draft, backfillDiyDraftCatalogIdentity: async value => value,
      resolveOrderPrintImages: async () => ({ previewUri: 'https://example.com/preview.png', printImg1: 'https://example.com/print.png' }),
      resolveOrderSourceByPlatform: () => 1, normalizePhoneNumber: value => value,
      createOrderUploadSourceSignature: () => 'signature', getAccessToken: () => 'token',
      getCurrentAccountStorageScope: async () => 'account', createOrderNo: () => 'order',
      toSafeNumber: value => Number(value ?? 0), debugOrder: () => {},
      orderApi: { save: async payload => { request = payload; return { orderId: '5' }; }, pay: async () => ({}) },
      unwrapApiResult: value => value, mapRemoteOrder: value => ({ ...value, product: {} }),
      attachDraftIdToOrder: order => order, mergeOrderProductSnapshot: (remote, saved) => ({ ...saved, ...remote }),
      mergeOrdersIntoCache: async () => {}, notifyOrderRecordUpdated: () => {},
      resolveRemoteOrderIdentifier: order => order.orderId,
      handleWechatPay: async () => ({}), getWechatPayResultExtraInfo: () => '',
    };
    for (const name of ['toNumericOrStringId', 'toApiId', 'resolveIsRingFromDraft', 'resolveOrderComponentPrices', 'buildRemoteCreatePayload']) {
      context[name] = loadFunction(repository, name, context);
    }
    const createPaidOrder = loadFunction(repository, 'createPaidOrder', context);
    const saved = await createPaidOrder({ sourceDraftId: 'draft', product, quantity: 1,
      address: { region: '地区', addressLine: '地址', phone: '13100000001' } });
    const expected = hasModel ? selectedModel : undefined;
    assert.equal(request.showModel, expected);
    assert.equal(saved.product.showModelUri, expected);
    assert.equal(saved.product.caseModelGlbUri, expected);
    assert.equal(request.printImg1, 'https://example.com/print.png');
  });
}

const screen = new URL('../../components/screens/craft/my-design-detail-screen.tsx', import.meta.url);
const isHistoricalCompositedModel = loadFunction(screen, 'isHistoricalCompositedModel');
const buildDesignRenderPlan = loadFunction(screen, 'buildDesignRenderPlan', { isHistoricalCompositedModel });

test('我的设计优先展示 showModel 并叠加单层或双层印刷图', () => {
  const design = { showModel: selectedModel, showImg: 'preview.png', printImg1: 'background.png' };
  const single = buildDesignRenderPlan(design, oldModel);
  assert.equal(single.modelUrl, selectedModel);
  assert.equal(single.foregroundTextureUri, design.printImg1);
  const dual = buildDesignRenderPlan({ ...design, printImg2: 'foreground.png' });
  assert.equal(dual.backgroundTextureUri, design.printImg1);
  assert.equal(dual.foregroundTextureUri, 'foreground.png');
});

test('我的设计无模型或缺少必要印刷图时显示 showImg；历史合成 GLB 直接展示', () => {
  const noModel = buildDesignRenderPlan({ showImg: 'preview.png', printImg1: 'print.png' });
  assert.equal(noModel.modelUrl, undefined);
  assert.equal(noModel.fallbackImageUri, 'preview.png');
  const noPrint = buildDesignRenderPlan({ showModel: selectedModel, showImg: 'preview.png' });
  assert.equal(noPrint.modelUrl, undefined);
  assert.equal(noPrint.fallbackImageUri, 'preview.png');
  const historical = buildDesignRenderPlan({ showModel: selectedModel, showModelType: 'composited-model' });
  assert.equal(historical.modelUrl, selectedModel);
  assert.equal(historical.overlayPrintLayers, false);
});

test('我的设计模型查询未完成时只展示 Loading，查询结束后才允许进入 3D 或图片分支', () => {
  const detailSource = readFileSync(new URL('../../components/screens/craft/my-design-detail-screen.tsx', import.meta.url), 'utf8');
  assert.match(detailSource, /const \[modelResolutionPending, setModelResolutionPending\] = useState\(false\)/);
  assert.match(detailSource, /setModelResolutionPending\(!nextDesign\.showModel && Boolean\(nextDesign\.modelId\)\)/);
  assert.match(detailSource, /expectModel=\{modelResolutionPending \|\| Boolean\(renderPlan\.modelUrl\)\}/);
  assert.match(detailSource, /setModelResolutionPending\(false\)/);
});
