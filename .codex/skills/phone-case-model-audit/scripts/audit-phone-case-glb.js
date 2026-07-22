#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const COMPONENT_COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const COMPONENT_SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

function fail(message) { throw new Error(message); }

function parseArguments(argv) {
  const positional = [];
  let baselinePath = 'assets/models/iphone17promax-clean.glb';
  let json = false;
  for (let index = 2; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--baseline') {
      baselinePath = argv[index + 1];
      if (!baselinePath || baselinePath.startsWith('--')) fail('--baseline 后必须提供 GLB 路径');
      index += 1;
    } else if (value === '--json') {
      json = true;
    } else if (value === '--help' || value === '-h') {
      console.log('用法: node audit-phone-case-glb.js <待检模型.glb> [--baseline <17PM基线.glb>] [--json]');
      process.exit(0);
    } else if (value.startsWith('--')) {
      fail(`不支持的参数: ${value}`);
    } else {
      positional.push(value);
    }
  }
  if (positional.length !== 1) fail('用法: node audit-phone-case-glb.js <待检模型.glb> [--baseline <17PM基线.glb>] [--json]');
  return { targetPath: path.resolve(positional[0]), baselinePath: path.resolve(baselinePath), json };
}

function readGlb(filePath) {
  const file = fs.readFileSync(filePath);
  if (file.length < 20 || file.readUInt32LE(0) !== GLB_MAGIC) fail(`不是有效 GLB: ${filePath}`);
  let offset = 12;
  let json;
  let binStart;
  while (offset + 8 <= file.length) {
    const length = file.readUInt32LE(offset);
    const type = file.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + length > file.length) fail(`GLB chunk 越界: ${filePath}`);
    if (type === JSON_CHUNK) json = JSON.parse(file.subarray(start, start + length).toString('utf8').trim());
    if (type === BIN_CHUNK) binStart = start;
    offset = start + length;
  }
  if (!json || binStart === undefined) fail(`GLB 缺少 JSON 或 BIN chunk: ${filePath}`);
  return { file, json, binStart };
}

function componentValue(file, type, offset) {
  if (type === 5126) return file.readFloatLE(offset);
  if (type === 5125) return file.readUInt32LE(offset);
  if (type === 5123) return file.readUInt16LE(offset);
  if (type === 5122) return file.readInt16LE(offset);
  if (type === 5121) return file.readUInt8(offset);
  if (type === 5120) return file.readInt8(offset);
  fail(`不支持 accessor componentType: ${type}`);
}

function scanAccessor(model, index) {
  const accessor = model.json.accessors?.[index];
  const bufferView = accessor && model.json.bufferViews?.[accessor.bufferView];
  const components = accessor && COMPONENT_COUNT[accessor.type];
  const size = accessor && COMPONENT_SIZE[accessor.componentType];
  if (!accessor || !bufferView || !components || !size) return null;
  const start = model.binStart + (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
  const stride = bufferView.byteStride || components * size;
  const min = Array(components).fill(Infinity);
  const max = Array(components).fill(-Infinity);
  const total = Array(components).fill(0);
  for (let row = 0; row < accessor.count; row += 1) {
    for (let component = 0; component < components; component += 1) {
      const value = componentValue(model.file, accessor.componentType, start + row * stride + component * size);
      min[component] = Math.min(min[component], value);
      max[component] = Math.max(max[component], value);
      total[component] += value;
    }
  }
  return { count: accessor.count, min, max, average: total.map((value) => value / accessor.count) };
}

function round(value) { return Number.isFinite(value) ? Number(value.toFixed(6)) : null; }
function vector(values) { return values.map(round); }
function normalized(values) {
  const length = Math.hypot(...values);
  return length > 0.000001 ? values.map((value) => value / length) : null;
}
function dot(a, b) { return a.reduce((result, value, index) => result + value * b[index], 0); }
function summary(bounds) {
  if (!bounds) return null;
  return { min: vector(bounds.min), max: vector(bounds.max), size: vector(bounds.max.map((value, index) => value - bounds.min[index])), count: bounds.count };
}
function normalizedName(value) { return String(value || '').trim().toLowerCase(); }

function inspectLayer(model, nodeIndex) {
  const node = model.json.nodes[nodeIndex];
  const mesh = model.json.meshes?.[node.mesh];
  const primitive = mesh?.primitives?.[0];
  if (!primitive) return null;
  const position = scanAccessor(model, primitive.attributes?.POSITION);
  const normal = scanAccessor(model, primitive.attributes?.NORMAL);
  const uv = scanAccessor(model, primitive.attributes?.TEXCOORD_0);
  return {
    nodeIndex,
    nodeName: node.name || null,
    meshName: mesh.name || null,
    materialName: Number.isInteger(primitive.material) ? model.json.materials?.[primitive.material]?.name || null : null,
    position: summary(position),
    uv: summary(uv),
    averageNormal: normal ? vector(normalized(normal.average) || normal.average) : null,
    triangleCount: Number.isInteger(primitive.indices) ? Math.floor((model.json.accessors?.[primitive.indices]?.count || 0) / 3) : Math.floor((position?.count || 0) / 3),
  };
}

function inspectModel(filePath) {
  const model = readGlb(filePath);
  const nodes = model.json.nodes || [];
  const named = (name) => nodes.flatMap((node, index) => normalizedName(node.name) === name ? [inspectLayer(model, index)] : []);
  return {
    filePath,
    fileSizeBytes: model.file.length,
    generator: model.json.asset?.generator || null,
    summary: { nodes: nodes.length, meshes: model.json.meshes?.length || 0, materials: model.json.materials?.length || 0, textures: model.json.textures?.length || 0, images: model.json.images?.length || 0 },
    meshNames: nodes.filter((node) => Number.isInteger(node.mesh)).map((node) => node.name || '(unnamed)'),
    background: named('background'),
    foreground: named('foreground'),
  };
}

function compareLayer(candidate, baseline, key) {
  const actual = candidate[key][0];
  const expected = baseline[key][0];
  if (!actual || !expected) return null;
  const ratio = (actualValues, baselineValues) => actualValues && baselineValues ? vector(actualValues.map((value, index) => value / baselineValues[index])) : null;
  return {
    positionSizeRatio: ratio(actual.position?.size, expected.position?.size),
    uvSizeRatio: ratio(actual.uv?.size, expected.uv?.size),
    normalDot: actual.averageNormal && expected.averageNormal ? round(dot(actual.averageNormal, expected.averageNormal)) : null,
  };
}

function audit(candidate, baseline) {
  const issues = [];
  for (const key of ['background', 'foreground']) {
    if (!candidate[key].length) issues.push({ severity: 'error', code: `MISSING_${key.toUpperCase()}`, message: `缺少名为 ${key} 的 mesh，App 不会挂载对应设计图。` });
    if (candidate[key].length > 1) issues.push({ severity: 'error', code: `DUPLICATE_${key.toUpperCase()}`, message: `存在多个名为 ${key} 的 mesh，贴图目标不唯一。` });
    if (candidate[key][0] && !candidate[key][0].uv) issues.push({ severity: 'error', code: `MISSING_${key.toUpperCase()}_UV`, message: `${key} 缺少 TEXCOORD_0。` });
  }
  if (candidate.background[0] && candidate.foreground[0]) {
    const background = candidate.background[0];
    const foreground = candidate.foreground[0];
    if (background.averageNormal && foreground.averageNormal && dot(background.averageNormal, foreground.averageNormal) < 0.98) issues.push({ severity: 'error', code: 'LAYER_NORMAL_MISMATCH', message: '两层法线方向不一致。' });
    const a = background.position?.size;
    const b = foreground.position?.size;
    if (a && b && a.some((value, index) => Math.abs(value - b[index]) > Math.max(value, b[index]) * 0.01)) issues.push({ severity: 'error', code: 'LAYER_SIZE_MISMATCH', message: '两层尺寸不一致。' });
  }
  return { status: issues.length ? 'failed' : 'passed', issues, candidate, baseline, comparison: { background: compareLayer(candidate, baseline, 'background'), foreground: compareLayer(candidate, baseline, 'foreground') } };
}

function compactNumber(value) {
  if (!Number.isFinite(value)) return '-';
  return String(Number(value.toFixed(3)));
}

function compactVector(values) {
  return values ? `(${values.map(compactNumber).join(', ')})` : '无';
}

function layerLine(label, layer) {
  if (!layer) return `${label}：缺失`;
  const uv = layer.uv ? `${compactVector(layer.uv.min)}-${compactVector(layer.uv.max)}` : '缺少 TEXCOORD_0';
  return `${label}：${layer.triangleCount} 个三角面，UV ${uv}，法线 ${compactVector(layer.averageNormal)}`;
}

function comparisonLine(label, comparison) {
  if (!comparison) return null;
  const position = comparison.positionSizeRatio ? compactVector(comparison.positionSizeRatio) : '无';
  const uv = comparison.uvSizeRatio ? compactVector(comparison.uvSizeRatio) : '无';
  return `与17PM ${label} 对比：尺寸比 ${position}，UV比 ${uv}，法线一致度 ${compactNumber(comparison.normalDot)}`;
}

function correction(issue) {
  const code = issue.code;
  if (code === 'MISSING_BACKGROUND' || code === 'MISSING_FOREGROUND') return '补齐独立完整的背壳印刷面，并严格命名为 background、foreground。';
  if (code.startsWith('DUPLICATE_')) return '每个印刷层只保留一个同名 mesh，避免贴图目标不唯一。';
  if (code.startsWith('MISSING_') && code.endsWith('_UV')) return '为缺失图层导出 TEXCOORD_0 UV。';
  if (code === 'LAYER_NORMAL_MISMATCH') return '统一两层法线方向，使其朝向背壳外侧。';
  if (code === 'LAYER_SIZE_MISMATCH') return '让 background 与 foreground 覆盖同一完整背壳印刷区域。';
  return '按以上问题修正模型后重新验收。';
}

function printCompactReport(result) {
  const { candidate, comparison, issues } = result;
  console.log(`结果：${result.status === 'passed' ? '通过' : '不通过'}`);
  console.log(`模型：${path.basename(candidate.filePath)}，${candidate.summary.nodes} 个节点，${candidate.summary.meshes} 个 mesh`);
  if (issues.length) {
    console.log(`原因：${issues.map((issue) => issue.message).join('；')}`);
    console.log(`处理：${correction(issues[0])}`);
    return;
  }
  console.log(layerLine('background', candidate.background[0]));
  console.log(layerLine('foreground', candidate.foreground[0]));
  const backgroundComparison = comparisonLine('background', comparison.background);
  const foregroundComparison = comparisonLine('foreground', comparison.foreground);
  if (backgroundComparison) console.log(backgroundComparison);
  if (foregroundComparison) console.log(foregroundComparison);
  console.log('结论：图层命名、UV 和两层结构满足项目贴图前提；实际覆盖和材质效果需在真机复核。');
}

try {
  const { targetPath, baselinePath, json } = parseArguments(process.argv);
  if (!fs.existsSync(targetPath)) fail(`找不到待检模型: ${targetPath}`);
  if (!fs.existsSync(baselinePath)) fail(`找不到 17PM 基线模型: ${baselinePath}`);
  const result = audit(inspectModel(targetPath), inspectModel(baselinePath));
  if (json) console.log(JSON.stringify(result, null, 2));
  else printCompactReport(result);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
