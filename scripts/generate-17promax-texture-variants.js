#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const SOURCE_GLB = 'C:\\Users\\18296\\Downloads\\Iphone17ProMax.glb';
const OUTPUT_DIR = 'C:\\Users\\18296\\Downloads\\Iphone17ProMax-textured-output';
const APP_PREVIEW_SAFE_OUTPUT_DIR = 'C:\\Users\\18296\\Downloads\\Iphone17ProMax-textured-output-app-preview-safe';
const ONLINE_VISIBLE_OUTPUT_DIR = 'C:\\Users\\18296\\Downloads\\Iphone17ProMax-textured-output-online-visible';
const TEXTURES = [
  'C:\\Users\\18296\\Downloads\\20260702-154715.png',
  'C:\\Users\\18296\\Downloads\\荣荣头像.jpg',
  'C:\\Users\\18296\\Downloads\\敢敢头像.jpg',
];

const GLB_MAGIC = 0x46546c67;
const GLB_VERSION = 2;
const JSON_CHUNK_TYPE = 0x4e4f534a;
const BIN_CHUNK_TYPE = 0x004e4942;

const VARIANTS = [
  { suffix: 'foreground-only', targets: ['foreground'], label: '单前景图' },
  { suffix: 'background-only', targets: ['background'], label: '单背景图' },
  { suffix: 'foreground-background', targets: ['foreground', 'background'], label: '前景图和背景图' },
];

function align4(value) {
  return (value + 3) & ~3;
}

function padBuffer(buffer, padByte) {
  const paddedLength = align4(buffer.length);
  if (paddedLength === buffer.length) {
    return buffer;
  }
  return Buffer.concat([buffer, Buffer.alloc(paddedLength - buffer.length, padByte)]);
}

function sanitizeFileName(value) {
  return path
    .basename(value, path.extname(value))
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function readGlb(filePath) {
  const buffer = fs.readFileSync(filePath);
  if (buffer.readUInt32LE(0) !== GLB_MAGIC) {
    throw new Error(`不是有效 GLB 文件: ${filePath}`);
  }
  if (buffer.readUInt32LE(4) !== GLB_VERSION) {
    throw new Error(`只支持 GLB 2.0: ${filePath}`);
  }

  let offset = 12;
  let json = null;
  let bin = Buffer.alloc(0);

  while (offset < buffer.length) {
    const chunkLength = buffer.readUInt32LE(offset);
    const chunkType = buffer.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    const chunk = buffer.subarray(chunkStart, chunkStart + chunkLength);

    if (chunkType === JSON_CHUNK_TYPE) {
      json = JSON.parse(chunk.toString('utf8').trim());
    } else if (chunkType === BIN_CHUNK_TYPE) {
      bin = Buffer.from(chunk);
    }

    offset = chunkStart + chunkLength;
  }

  if (!json) {
    throw new Error(`GLB 缺少 JSON chunk: ${filePath}`);
  }

  return { json, bin };
}

function writeGlb(filePath, json, bin) {
  const jsonBuffer = padBuffer(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const binBuffer = padBuffer(bin, 0x00);
  const totalLength = 12 + 8 + jsonBuffer.length + (binBuffer.length > 0 ? 8 + binBuffer.length : 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(GLB_VERSION, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuffer.length, 0);
  jsonHeader.writeUInt32LE(JSON_CHUNK_TYPE, 4);

  if (binBuffer.length === 0) {
    fs.writeFileSync(filePath, Buffer.concat([header, jsonHeader, jsonBuffer]));
    return;
  }

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuffer.length, 0);
  binHeader.writeUInt32LE(BIN_CHUNK_TYPE, 4);
  fs.writeFileSync(filePath, Buffer.concat([header, jsonHeader, jsonBuffer, binHeader, binBuffer]));
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function getNodeMeshes(json, nodeName) {
  const matched = [];
  const nodes = json.nodes || [];

  function collect(nodeIndex) {
    const node = nodes[nodeIndex];
    if (!node) {
      return;
    }
    if (Number.isInteger(node.mesh)) {
      matched.push({ nodeIndex, meshIndex: node.mesh });
    }
    for (const childIndex of node.children || []) {
      collect(childIndex);
    }
  }

  nodes.forEach((node, index) => {
    if (node.name === nodeName) {
      collect(index);
    }
  });

  return matched;
}

function addPngBufferView(json, bin, pngBuffer, name) {
  json.buffers = json.buffers || [{ byteLength: 0 }];
  json.bufferViews = json.bufferViews || [];

  const byteOffset = align4(bin.length);
  const nextBin = Buffer.concat([
    bin,
    Buffer.alloc(byteOffset - bin.length, 0x00),
    pngBuffer,
  ]);

  const bufferViewIndex = json.bufferViews.length;
  json.bufferViews.push({
    buffer: 0,
    byteOffset,
    byteLength: pngBuffer.length,
    name: `${name}_bufferView`,
  });

  json.buffers[0].byteLength = nextBin.length;
  return { bufferViewIndex, bin: nextBin };
}

function replaceBaseColorImageForTargets(json, bufferViewIndex, targets, textureName) {
  json.materials = json.materials || [];
  json.textures = json.textures || [];
  json.images = json.images || [];
  const changed = [];

  for (const target of targets) {
    const meshes = getNodeMeshes(json, target);
    if (meshes.length === 0) {
      throw new Error(`模型里没有找到节点: ${target}`);
    }

    for (const { nodeIndex, meshIndex } of meshes) {
      const mesh = json.meshes?.[meshIndex];
      if (!mesh?.primitives?.length) {
        continue;
      }

      mesh.primitives.forEach((primitive, primitiveIndex) => {
        if (!Number.isInteger(primitive.material)) {
          const materialIndex = json.materials.length;
          json.materials.push({
            name: `${target}_generated_material`,
            doubleSided: true,
            pbrMetallicRoughness: {
              baseColorFactor: [1, 1, 1, 1],
              metallicFactor: 0,
              roughnessFactor: 0.5,
            },
          });
          primitive.material = materialIndex;
        }

        const material = json.materials[primitive.material];
        material.pbrMetallicRoughness = material.pbrMetallicRoughness || {};
        material.pbrMetallicRoughness.baseColorFactor = [1, 1, 1, 1];

        const textureInfo = material.pbrMetallicRoughness.baseColorTexture;
        let textureIndex = textureInfo?.index;
        let imageIndex;
        if (!Number.isInteger(textureIndex) || !json.textures[textureIndex]) {
          imageIndex = json.images.length;
          json.images.push({
            bufferView: bufferViewIndex,
            mimeType: 'image/png',
            name: `${textureName}_image`,
          });
          textureIndex = json.textures.length;
          json.textures.push({
            sampler: 0,
            source: imageIndex,
            name: `${target}_generated_texture`,
          });
          material.pbrMetallicRoughness.baseColorTexture = { index: textureIndex };
        } else {
          imageIndex = json.textures[textureIndex].source;
          if (!Number.isInteger(imageIndex) || !json.images[imageIndex]) {
            imageIndex = json.images.length;
            json.images.push({
              bufferView: bufferViewIndex,
              mimeType: 'image/png',
              name: `${textureName}_image`,
            });
            json.textures[textureIndex] = {
              ...json.textures[textureIndex],
              source: imageIndex,
            };
          } else {
            json.images[imageIndex] = {
              ...json.images[imageIndex],
              bufferView: bufferViewIndex,
              mimeType: 'image/png',
            };
          }
        }

        changed.push({
          target,
          nodeIndex,
          meshIndex,
          primitiveIndex,
          materialIndex: primitive.material,
          textureIndex,
          imageIndex,
        });
      });
    }
  }

  return changed;
}

async function createVariant(source, texturePath, variant) {
  const textureSlug = sanitizeFileName(texturePath);
  const textureBuffer = await sharp(texturePath)
    .rotate()
    .png()
    .toBuffer();

  const json = cloneJson(source.json);
  let bin = Buffer.from(source.bin);
  const textureName = `${textureSlug}_${variant.suffix}`;
  const addedTextureData = addPngBufferView(json, bin, textureBuffer, textureName);
  bin = addedTextureData.bin;
  const changed = replaceBaseColorImageForTargets(
    json,
    addedTextureData.bufferViewIndex,
    variant.targets,
    textureName
  );

  const outputPath = path.join(OUTPUT_DIR, `${textureSlug}-${variant.suffix}.glb`);
  writeGlb(outputPath, json, bin);

  const appPreviewSafeJson = cloneJson(json);
  for (const node of appPreviewSafeJson.nodes || []) {
    if (node.name === 'foreground') {
      node.name = 'baked_foreground';
    } else if (node.name === 'background') {
      node.name = 'baked_background';
    }
  }
  const appPreviewSafeOutputPath = path.join(
    APP_PREVIEW_SAFE_OUTPUT_DIR,
    `${textureSlug}-${variant.suffix}-app-preview-safe.glb`
  );
  writeGlb(appPreviewSafeOutputPath, appPreviewSafeJson, bin);

  const onlineVisibleJson = cloneJson(json);
  const onlineVisibleTargets = Array.from(new Set([...variant.targets, 'BeiBan']));
  replaceBaseColorImageForTargets(
    onlineVisibleJson,
    addedTextureData.bufferViewIndex,
    onlineVisibleTargets,
    `${textureName}_online_visible`
  );
  const onlineVisibleOutputPath = path.join(
    ONLINE_VISIBLE_OUTPUT_DIR,
    `${textureSlug}-${variant.suffix}-online-visible.glb`
  );
  writeGlb(onlineVisibleOutputPath, onlineVisibleJson, bin);

  return { outputPath, appPreviewSafeOutputPath, onlineVisibleOutputPath, changed };
}

async function main() {
  if (!fs.existsSync(SOURCE_GLB)) {
    throw new Error(`找不到源模型: ${SOURCE_GLB}`);
  }
  for (const texturePath of TEXTURES) {
    if (!fs.existsSync(texturePath)) {
      throw new Error(`找不到贴图: ${texturePath}`);
    }
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(APP_PREVIEW_SAFE_OUTPUT_DIR, { recursive: true });
  fs.mkdirSync(ONLINE_VISIBLE_OUTPUT_DIR, { recursive: true });
  const source = readGlb(SOURCE_GLB);

  const nodeNames = new Set((source.json.nodes || []).map((node) => node.name).filter(Boolean));
  for (const requiredNode of ['foreground', 'background']) {
    if (!nodeNames.has(requiredNode)) {
      throw new Error(`源模型缺少节点: ${requiredNode}`);
    }
  }

  console.log(`源模型: ${SOURCE_GLB}`);
  console.log(`输出目录: ${OUTPUT_DIR}`);
  console.log(`App 预览专用输出目录: ${APP_PREVIEW_SAFE_OUTPUT_DIR}`);
  console.log(`在线预览强制可见输出目录: ${ONLINE_VISIBLE_OUTPUT_DIR}`);
  console.log('');

  for (const texturePath of TEXTURES) {
    console.log(`贴图: ${texturePath}`);
    for (const variant of VARIANTS) {
      const result = await createVariant(source, texturePath, variant);
      console.log(`  ${variant.label}: ${result.outputPath}`);
      console.log(`    App 预览专用: ${result.appPreviewSafeOutputPath}`);
      console.log(`    在线预览强制可见: ${result.onlineVisibleOutputPath}`);
    }
    console.log('');
  }

  console.log('完成，共生成标准 GLB 9 个，App 预览专用 GLB 9 个，在线预览强制可见 GLB 9 个。');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
