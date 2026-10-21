import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load(path, dependencies = {}) {
  const module = { exports: {} };
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, {
    module,
    exports: module.exports,
    require(name) {
      if (name in dependencies) return dependencies[name];
      throw new Error(`未提供依赖：${name}`);
    },
  });
  return module.exports;
}

const constants = load('./constants.ts');
const textLayout = load('./text-layout.ts', { './constants': constants });
const queries = load('./queries.ts', { './constants': constants, './text-layout': textLayout });
const commands = load('./commands.ts', { './constants': constants, './queries': queries, './text-layout': textLayout });

function createDraft() {
  const draft = queries.createEmptyDraft({ draftId: 'command-test', modelName: '测试机型', craftMode: 'dual' });
  const element = (id, scene, x = 0) => ({
    id,
    type: 'text',
    scene,
    name: id,
    text: id,
    color: '#000000',
    fontSize: 20,
    fontWeight: '400',
    fontPresetKey: 'default',
    align: 'left',
    opacity: 1,
    locked: false,
    visible: true,
    transform: { x, y: 0, width: 80, height: 40, rotation: 0 },
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
  });
  draft.scenes.background.elements = [element('background-a', 'background')];
  draft.scenes.foreground.elements = [element('foreground-a', 'foreground', 10), element('foreground-b', 'foreground', 20)];
  draft.activeScene = 'foreground';
  draft.exports.renderedPreviewUri = 'file://old-preview';
  draft.exports.printImg1Uri = 'file://old-print';
  draft.exports.factoryCompositeStatus = 'ready';
  draft.exports.factoryCompositeImg1Uri = 'file://old-composite';
  return draft;
}

test('混排输入的自动框不超画布，手动宽度保持不变且成图失效', () => {
  const text = '72378837377:737377737 二二二二特特特特点服了服了';
  const draft = createDraft();
  const next = commands.applyDiyCommand(draft, commands.setTextContent('foreground-a', text));
  assert.ok(next.scenes.foreground.elements[0].transform.width <= constants.DIY_CANVAS_WIDTH);
  draft.scenes.foreground.elements[0].boxMode = 'fixed';
  const fixed = commands.applyDiyCommand(draft, commands.setTextContent('foreground-a', text));
  const element = fixed.scenes.foreground.elements[0];
  assert.equal(element.transform.width, 80);
  assert.ok(element.transform.height > 40);
  assert.equal(element.layoutLines.join(''), text);
  assert.equal(fixed.exports.renderedPreviewUri, undefined);
});

test('无效领域命令不克隆草稿、不失效旧成图', () => {
  const draft = createDraft();
  const before = structuredClone(draft);
  assert.equal(commands.applyDiyCommand(draft, commands.removeElement('missing')), null);
  assert.equal(commands.applyDiyCommand(draft, commands.reorderElement('background-a', 'back')), null);
  assert.equal(commands.applyDiyCommand(draft, commands.setActiveScene('foreground')), null);
  assert.equal(commands.applyDiyCommand(draft, commands.updateTransform('foreground-a', {})), null);
  assert.equal(commands.applyDiyCommand(draft, commands.setSceneOpacity('foreground', 0.5)), null);
  assert.deepEqual(JSON.parse(JSON.stringify(draft)), JSON.parse(JSON.stringify(before)));
});

test('锁定元素拒绝变换，且变换命令统一限制尺寸并归一角度', () => {
  const draft = createDraft();
  draft.scenes.foreground.elements[0].locked = true;
  assert.equal(commands.applyDiyCommand(draft, commands.updateTransform('foreground-a', { x: 30 })), null);

  draft.scenes.foreground.elements[0].locked = false;
  const next = commands.applyDiyCommand(draft, commands.updateTransform('foreground-a', { width: 1, height: 1, rotation: -90 }));
  assert.ok(next);
  assert.equal(next.scenes.foreground.elements[0].transform.width, constants.DIY_MIN_ELEMENT_SIZE);
  assert.equal(next.scenes.foreground.elements[0].transform.height, constants.DIY_MIN_ELEMENT_SIZE);
  assert.equal(next.scenes.foreground.elements[0].transform.rotation, 270);
  assert.equal(next.exports.renderedPreviewUri, undefined);
  assert.equal(next.exports.printImg1Uri, undefined);
  assert.equal(next.exports.factoryCompositeStatus, 'idle');
  assert.equal(next.exports.factoryCompositeImg1Uri, undefined);
  assert.equal(draft.scenes.foreground.elements[0].transform.width, 80);
});

test('文本框缩放命令只更新整体比例，字体测量扩框不受影响', () => {
  const draft = createDraft();
  const resized = commands.applyDiyCommand(
    draft,
    commands.updateTransform('foreground-a', { width: 40, height: 20 }, { textScale: 0.5 })
  );
  assert.ok(resized);
  assert.equal(resized.scenes.foreground.elements[0].transform.width, 40);
  assert.equal(resized.scenes.foreground.elements[0].fontSize, 20);
  assert.equal(resized.scenes.foreground.elements[0].textScale, 0.5);
  assert.equal(commands.scaleTextScale(80, 40, 40, 20, 20), 0.5);

  const measured = commands.applyDiyCommand(
    resized,
    commands.updateTransform('foreground-a', { width: 80 })
  );
  assert.ok(measured);
  assert.equal(measured.scenes.foreground.elements[0].fontSize, 20);
  assert.equal(measured.scenes.foreground.elements[0].textScale, 0.5);
  assert.equal(commands.scaleTextScale(40, 80, 20, 40, 20), 2);
});

test('文本框缩放保留原有分行，连续往返不会继续缩小字号', () => {
  const draft = createDraft();
  const withText = commands.applyDiyCommand(
    draft,
    commands.setTextContent('foreground-a', '一二三四五六七八九十ABCDEFGHIJ')
  );
  const beforeLines = Array.from(withText.scenes.foreground.elements[0].layoutLines);
  const smaller = commands.applyDiyCommand(
    withText,
    commands.updateTransform('foreground-a', { width: 40, height: 20 }, { textScale: 0.5 })
  );
  assert.deepEqual(Array.from(smaller.scenes.foreground.elements[0].layoutLines), beforeLines);
  const larger = commands.applyDiyCommand(
    smaller,
    commands.updateTransform('foreground-a', { width: 80, height: 40 }, { textScale: 1 })
  );
  assert.deepEqual(Array.from(larger.scenes.foreground.elements[0].layoutLines), beforeLines);
  assert.equal(larger.scenes.foreground.elements[0].fontSize, 20);
  assert.equal(larger.scenes.foreground.elements[0].textScale, 1);
  assert.equal(commands.scaleTextScale(80, 40, 40, 20, 20), 0.5);
  assert.equal(commands.scaleTextScale(40, 80, 20, 40, 20), 2);
});

test('旧草稿缺少文字缩放基准时重置为当前文本框，避免旧比例污染', () => {
  const draft = createDraft();
  const element = draft.scenes.foreground.elements[0];
  element.textScale = 0.2;
  const normalized = queries.normalizeDiyTextScale(draft);
  assert.equal(normalized.scenes.foreground.elements[0].textScale, 1);
  assert.equal(normalized.scenes.foreground.elements[0].textBaseWidth, 80);
  assert.equal(normalized.scenes.foreground.elements[0].textBaseHeight, 40);
});

test('排序命令按底到顶顺序移动并保持场景边界', () => {
  const draft = createDraft();
  const moved = commands.applyDiyCommand(draft, commands.reorderElement('foreground-a', 'front'));
  assert.ok(moved);
  assert.deepEqual(Array.from(moved.scenes.foreground.elements, (item) => item.id), ['foreground-b', 'foreground-a']);

  const movedBack = commands.applyDiyCommand(moved, commands.reorderElement('foreground-a', 'back'));
  assert.ok(movedBack);
  assert.deepEqual(Array.from(movedBack.scenes.foreground.elements, (item) => item.id), ['foreground-a', 'foreground-b']);
  assert.equal(movedBack.scenes.background.elements[0].id, 'background-a');
});

test('透明度、显隐和锁定命令统一失效成图并保留元素预算', () => {
  const draft = createDraft();
  const hidden = commands.applyDiyCommand(draft, commands.setElementVisibility('foreground-a'));
  assert.ok(hidden);
  assert.equal(hidden.scenes.foreground.elements[0].visible, false);
  assert.equal(hidden.scenes.foreground.elements.length, 2);

  const locked = commands.applyDiyCommand(hidden, commands.setElementLocked('foreground-a', true));
  assert.ok(locked);
  assert.equal(locked.scenes.foreground.elements[0].locked, true);

  const opacity = commands.applyDiyCommand(locked, commands.setSceneOpacity('foreground', 0));
  assert.ok(opacity);
  assert.equal(opacity.scenes.foreground.backgroundOpacity, 0.1);
  assert.equal(opacity.exports.factoryCompositeStatus, 'idle');
});

test('图片铺满与还原通过领域命令写回，并拒绝锁定图片', () => {
  const draft = createDraft();
  const image = draft.scenes.foreground.elements[0];
  draft.scenes.foreground.elements[0] = {
    ...image,
    type: 'image',
    assetId: 'asset-image',
    contentMode: 'contain',
    transform: { x: 20, y: 30, width: 80, height: 40, rotation: 12 },
  };
  const filled = commands.applyDiyCommand(
    draft,
    commands.toggleImageFill('foreground-a', { width: 100, height: 200 })
  );
  assert.ok(filled);
  assert.equal(filled.scenes.foreground.elements[0].contentMode, 'cover');
  const filledTransform = filled.scenes.foreground.elements[0].transform;
  assert.equal(filledTransform.x, 0);
  assert.equal(filledTransform.y, 0);
  assert.equal(filledTransform.width, constants.DIY_CANVAS_WIDTH);
  assert.equal(filledTransform.height, constants.DIY_CANVAS_HEIGHT);
  assert.equal(filledTransform.rotation, 0);

  const restored = commands.applyDiyCommand(
    filled,
    commands.toggleImageFill('foreground-a', { width: 100, height: 200 })
  );
  assert.ok(restored);
  assert.equal(restored.scenes.foreground.elements[0].contentMode, 'contain');
  assert.equal(restored.scenes.foreground.elements[0].transform.width, 100);
  assert.equal(restored.scenes.foreground.elements[0].transform.height, 200);

  restored.scenes.foreground.elements[0].locked = true;
  assert.equal(commands.applyDiyCommand(restored, commands.toggleImageFill('foreground-a', { width: 100, height: 200 })), null);
});

test('文字内容和样式命令只更新文字元素并限制字号', () => {
  const draft = createDraft();
  const changed = commands.applyDiyCommand(draft, commands.setTextContent('foreground-a', '新内容'));
  assert.ok(changed);
  assert.equal(changed.scenes.foreground.elements[0].text, '新内容');
  assert.equal(changed.exports.renderedPreviewUri, undefined);

  const styled = commands.applyDiyCommand(changed, commands.setTextStyle('foreground-a', {
    color: '#ff0000',
    fontSize: 999,
  }));
  assert.ok(styled);
  assert.equal(styled.scenes.foreground.elements[0].color, '#ff0000');
  assert.equal(styled.scenes.foreground.elements[0].fontSize, 72);
  assert.equal(commands.applyDiyCommand(styled, commands.setTextStyle('foreground-a', { fontSize: 72 })), null);
  assert.equal(commands.applyDiyCommand(styled, commands.setTextContent('missing-text', '错误类型')), null);
});

test('手动放大或缩小的文字改色保留比例、变换和分行，保存重读后仍保持', () => {
  for (const scale of [0.5, 2.4]) {
    const draft = createDraft();
    const element = draft.scenes.foreground.elements[0];
    element.textBaseWidth = 80;
    element.textBaseHeight = 40;
    element.layoutLines = ['手动缩放', 'Ab123'];
    element.outlineColor = '#fff';
    element.outlineWidth = 1.6;
    const resized = commands.applyDiyCommand(draft, commands.updateTransform(element.id, {
      width: 80 * scale, height: 40 * scale, x: 42, y: 63, rotation: 30, flipX: true,
    }, { textScale: scale }));
    const before = resized.scenes.foreground.elements[0];
    const recolored = commands.applyDiyCommand(resized, commands.setTextStyle(element.id, { color: '#ff0000' }));
    const restored = queries.normalizeDiyTextScale(JSON.parse(JSON.stringify(recolored)));
    const after = restored.scenes.foreground.elements[0];
    assert.equal(after.color, '#ff0000');
    assert.equal(after.textScale, scale);
    for (const key of ['transform', 'layoutLines', 'textBaseWidth', 'textBaseHeight', 'fontSize', 'outlineWidth', 'outlineColor']) {
      assert.equal(JSON.stringify(after[key]), JSON.stringify(before[key]), key);
    }
    assert.equal(recolored.exports.renderedPreviewUri, undefined);
    assert.equal(recolored.exports.printImg1Uri, undefined);
    assert.equal(commands.applyDiyCommand(recolored, commands.setTextStyle(element.id, { color: '#ff0000' })), null);
  }
});

test('缩放后的多行文字切换字体和字重保持显示比例及排版，连续切换和重读不回退', () => {
  for (const scale of [0.5, 2.4]) {
    const draft = createDraft();
    const element = draft.scenes.foreground.elements[0];
    element.text = '手动缩放\nAb123';
    element.layoutLines = ['手动缩放', 'Ab123'];
    element.textBaseWidth = 80;
    element.textBaseHeight = 40;
    element.outlineColor = '#fff';
    element.outlineWidth = 1.6;
    let current = commands.applyDiyCommand(draft, commands.updateTransform(element.id, {
      width: 80 * scale, height: 40 * scale, x: 42, y: 63, rotation: 30, flipX: true,
    }, { textScale: scale }));
    const before = current.scenes.foreground.elements[0];
    for (const patch of [
      { fontPresetKey: 'remote-a', fontFamily: 'RemoteA', fontWeight: '400' },
      { fontPresetKey: 'remote-a', fontFamily: 'RemoteA-Bold', fontWeight: '700' },
      { fontPresetKey: 'remote-b', fontFamily: 'RemoteB', fontWeight: '400' },
      { color: '#ff0000' },
    ]) {
      current = commands.applyDiyCommand(current, commands.setTextStyle(element.id, patch));
      const restored = queries.normalizeDiyTextScale(JSON.parse(JSON.stringify(current)));
      const after = restored.scenes.foreground.elements[0];
      for (const [key, value] of Object.entries(patch)) assert.equal(after[key], value);
      for (const key of ['textScale', 'transform', 'layoutLines', 'textBaseWidth', 'textBaseHeight', 'fontSize', 'outlineWidth', 'outlineColor']) {
        assert.equal(JSON.stringify(after[key]), JSON.stringify(before[key]), key);
      }
      assert.equal(after.fontSize * after.textScale, before.fontSize * scale);
      assert.equal(current.exports.printImg1Uri, undefined);
      assert.equal(commands.applyDiyCommand(current, commands.setTextStyle(element.id, patch)), null);
    }
  }
});

test('描边命令支持图片和文字，0 关闭并清理颜色来源', () => {
  const draft = createDraft();
  draft.scenes.foreground.elements.push({
    id: 'foreground-image',
    type: 'image',
    scene: 'foreground',
    name: '图片',
    assetId: 'asset-1',
    contentMode: 'contain',
    opacity: 1,
    locked: false,
    visible: true,
    transform: { x: 0, y: 0, width: 80, height: 80, rotation: 0 },
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
  });

  const outlined = commands.applyDiyCommand(draft, commands.setImageOutline('foreground-image', {
    outlineColor: '#00ff00',
    outlineCustomColor: '#123456',
    outlineColorSource: 'custom',
    outlineWidth: 8,
  }));
  assert.ok(outlined);
  assert.equal(outlined.scenes.foreground.elements[2].outlineWidth, 8);
  const textOutlined = commands.applyDiyCommand(outlined, commands.setImageOutline('foreground-a', {
    outlineColor: '#fff', outlineWidth: 2,
  }));
  assert.equal(textOutlined.scenes.foreground.elements[0].outlineWidth, 2, '文字粗细上限 2');

  const cleared = commands.applyDiyCommand(outlined, commands.setImageOutline('foreground-image', {
    outlineColor: '#00ff00',
    outlineWidth: 0,
  }));
  assert.ok(cleared);
  assert.equal(cleared.scenes.foreground.elements[2].outlineWidth, undefined);
  assert.equal(cleared.scenes.foreground.elements[2].outlineColor, undefined);
});

test('新增命令统一执行双场景 20 层预算并拒绝重复 ID', () => {
  const draft = createDraft();
  const newElement = { ...draft.scenes.foreground.elements[0], id: 'foreground-new' };
  const inserted = commands.applyDiyCommand(draft, commands.insertElement(newElement));
  assert.ok(inserted);
  assert.equal(inserted.scenes.foreground.elements.length, 3);
  assert.equal(commands.applyDiyCommand(inserted, commands.insertElement(newElement)), null);

  const full = createDraft();
  full.scenes.background.elements = Array.from({ length: 10 }, (_, index) => ({
    ...newElement,
    id: `background-${index}`,
    scene: 'background',
  }));
  full.scenes.foreground.elements = Array.from({ length: 10 }, (_, index) => ({
    ...newElement,
    id: `foreground-${index}`,
    scene: 'foreground',
  }));
  assert.equal(commands.applyDiyCommand(full, commands.insertElement({ ...newElement, id: 'overflow' })), null);
  assert.equal(full.scenes.background.elements.length + full.scenes.foreground.elements.length, 20);
});

test('文字描边六档存储、复制和导出失效，0 清理样式，越界/非有限值归一化', () => {
  for (const width of constants.DIY_TEXT_OUTLINE_WIDTH_PRESETS) {
    const draft = createDraft();
    draft.scenes.foreground.elements[0].outlineWidth = 2;
    draft.scenes.foreground.elements[0].outlineColor = '#fff';
    const next = commands.applyDiyCommand(draft, commands.setImageOutline('foreground-a', {
      outlineWidth: width, outlineColor: '#f00', outlineCustomColor: '#f00', outlineColorSource: 'custom',
    }));
    assert.equal(next.scenes.foreground.elements[0].outlineWidth, width || undefined);
    assert.equal(next.exports.printImg1Uri, undefined);
    assert.equal(next.exports.factoryCompositeStatus, 'idle');
    const restored = JSON.parse(JSON.stringify(next));
    const copied = commands.applyDiyCommand(restored, commands.insertElement({ ...restored.scenes.foreground.elements[0], id: 'text-copy' }));
    assert.equal(copied.scenes.foreground.elements.find(item => item.id === 'text-copy').outlineWidth, width || undefined);
    if (width === 0) {
      for (const key of ['outlineColor', 'outlineCustomColor', 'outlineColorSource']) assert.equal(next.scenes.foreground.elements[0][key], undefined);
    }
  }
  for (const [input, expected] of [[-1, undefined], [10, 2], [0.61, 0.8], [NaN, undefined], [Infinity, undefined]]) {
    const next = commands.applyDiyCommand(createDraft(), commands.setImageOutline('foreground-a', { outlineWidth: input, outlineColor: '#fff' }));
    assert.equal(next?.scenes.foreground.elements[0].outlineWidth, expected);
  }
});

test('抠图增量保留当前变换、样式和场景，拒绝删除或换图后的目标', () => {
  const draft = createDraft();
  const image = queries.createImageLikeElement({ type: 'image', scene: 'background', name: '图片', assetId: 'source', width: 100, height: 100 });
  image.transform.x = 73;
  image.opacity = 0.4;
  draft.scenes.background.elements.push(image);
  const asset = { id: 'cutout', uri: 'file:///cutout.png', width: 100, height: 100 };
  const result = { ...image, type: 'cutout', assetId: asset.id, transform: { ...image.transform, x: 0 } };
  const command = commands.applyPreparedImageAsset(result, asset, 'source');
  const next = command(draft);
  assert.equal(next.scenes.background.elements.at(-1).transform.x, 73);
  assert.equal(next.scenes.background.elements.at(-1).opacity, 0.4);
  assert.equal(next.activeScene, 'foreground');
  assert.equal(next.exports.printImg1Uri, undefined);
  image.assetId = 'changed';
  assert.equal(command(draft), null);
  draft.scenes.background.elements.pop();
  assert.equal(command(draft), null);
});
