const fs = require('fs');
const path = require('path');

const PHONE = process.env.API_TEST_PHONE || '13100000001';
const SMS_CODE = process.env.API_TEST_SMS_CODE || '111111';
const ROOT = process.cwd();
const OPENAPI_FILE = path.join(ROOT, '接口文档.openapi.json');
const ENV_FILE = path.join(ROOT, '.env.development');
const OUT_DIR = path.join(ROOT, 'docs', 'plans');
const SUCCESS_CODE = '10000';
const DEFAULT_TIMEOUT_MS = 15000;

function readEnvValue(name) {
  if (!fs.existsSync(ENV_FILE)) {
    return '';
  }

  const raw = fs.readFileSync(ENV_FILE, 'utf8');
  const line = raw
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`));

  return line ? line.slice(name.length + 1).trim() : '';
}

const BASE_URL = readEnvValue('EXPO_PUBLIC_API_BASE_URL') || 'http://8.141.81.252:8098';
const TIMEOUT_MS = Number(readEnvValue('EXPO_PUBLIC_API_TIMEOUT')) || DEFAULT_TIMEOUT_MS;
const openapi = JSON.parse(fs.readFileSync(OPENAPI_FILE, 'utf8'));

function normalizeCode(code) {
  if (code === 10000) {
    return SUCCESS_CODE;
  }

  if (typeof code === 'string') {
    return code.trim();
  }

  return String(code ?? '');
}

function isSuccessCode(code) {
  return normalizeCode(code) === SUCCESS_CODE;
}

function resolveRef(ref) {
  const prefix = '#/components/schemas/';
  if (!ref || typeof ref !== 'string' || !ref.startsWith(prefix)) {
    return null;
  }

  return openapi.components?.schemas?.[ref.slice(prefix.length)] ?? null;
}

function resolveSchema(schema) {
  if (!schema) {
    return null;
  }

  if (schema.$ref) {
    return resolveSchema(resolveRef(schema.$ref));
  }

  if (Array.isArray(schema.allOf)) {
    return schema.allOf.reduce(
      (merged, item) => {
        const resolved = resolveSchema(item);
        return {
          ...merged,
          ...resolved,
          properties: {
            ...(merged.properties || {}),
            ...(resolved?.properties || {}),
          },
          required: [...new Set([...(merged.required || []), ...(resolved?.required || [])])],
        };
      },
      { properties: {}, required: [] }
    );
  }

  return schema;
}

function getOperation(pathTemplate, method) {
  return openapi.paths?.[pathTemplate]?.[method.toLowerCase()] ?? null;
}

function compareRequest(pathTemplate, method, body) {
  const operation = getOperation(pathTemplate, method);
  const schema = resolveSchema(operation?.requestBody?.content?.['application/json']?.schema);
  const expectedFields = Object.keys(schema?.properties || {});
  const requiredFields = Array.isArray(schema?.required) ? schema.required : [];
  const actualFields = body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body) : [];

  return {
    documented: Boolean(operation),
    expectedFields,
    requiredFields,
    actualFields,
    missingRequiredFields: requiredFields.filter((field) => !actualFields.includes(field)),
    extraFields: expectedFields.length
      ? actualFields.filter((field) => !expectedFields.includes(field))
      : [],
  };
}

function extractArray(data) {
  if (Array.isArray(data)) {
    return data;
  }

  if (data && typeof data === 'object') {
    const list = data.records ?? data.rows ?? data.items ?? data.list ?? data.data;
    if (Array.isArray(list)) {
      return list;
    }
  }

  return [];
}

function pickFirst(data) {
  const list = extractArray(data);
  return list[0] || null;
}

function redactValue(key, value) {
  if (value && typeof value === 'object') {
    return redactPayload(value);
  }

  return /token|password|smsCode|phone|code|paySign|prepayId/i.test(key) ? '<redacted>' : value;
}

function redactPayload(value) {
  if (Array.isArray(value)) {
    return value.map((item) => redactPayload(item));
  }

  if (!value || typeof value !== 'object') {
    return value ?? null;
  }

  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redactValue(key, item)]));
}

function getId(item) {
  if (!item || typeof item !== 'object') {
    return '';
  }

  return String(item.pkId ?? item.id ?? item.orderId ?? item.brandId ?? '');
}

async function request({ method, path: requestPath, token, body }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const started = performance.now();

  try {
    const response = await fetch(`${BASE_URL}${requestPath}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await response.text();
    let payload = null;

    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = { raw: text };
    }

    return {
      httpStatus: response.status,
      ms: Number((performance.now() - started).toFixed(1)),
      payload,
      networkError: '',
    };
  } catch (error) {
    return {
      httpStatus: 0,
      ms: Number((performance.now() - started).toFixed(1)),
      payload: {
        code: error?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR',
        msg: error?.message || String(error),
      },
      networkError: error?.message || String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

function summarizeCase(input, result) {
  const code = result.payload && typeof result.payload === 'object' && 'code' in result.payload
    ? result.payload.code
    : 'RAW';
  const msg = result.payload?.msg || result.networkError || '';
  const businessSuccess = isSuccessCode(code);
  const reachable = result.httpStatus > 0 && result.httpStatus < 500;
  const expectedBusinessSuccess = input.expectBusinessSuccess !== false;
  const requestCheck = compareRequest(input.pathTemplate, input.method, input.body);
  const count = extractArray(result.payload?.data).length;
  const ok =
    input.skipped ||
    (reachable &&
      requestCheck.documented &&
      requestCheck.missingRequiredFields.length === 0 &&
      (!expectedBusinessSuccess || businessSuccess));

  return {
    flow: input.flow,
    page: input.page,
    name: input.name,
    method: input.method,
    pathTemplate: input.pathTemplate,
    path: input.path,
    skipped: Boolean(input.skipped),
    skipReason: input.skipReason || '',
    httpStatus: result.httpStatus,
    code,
    msg,
    ms: result.ms,
    count,
    reachable,
    businessSuccess,
    expectBusinessSuccess: expectedBusinessSuccess,
    ok,
    requestBody: redactPayload(input.body),
    requestCheck,
    responseDataPreview: pickFirst(result.payload?.data),
  };
}

async function runCase(report, context, input) {
  if (input.skipped) {
    const skipped = summarizeCase(input, {
      httpStatus: 0,
      ms: 0,
      payload: { code: 'SKIPPED', msg: input.skipReason || 'Skipped' },
      networkError: '',
    });
    report.results.push(skipped);
    return { summary: skipped, payload: null };
  }

  const prepared = typeof input.prepare === 'function' ? input.prepare(context) : input;
  const result = await request({
    method: prepared.method,
    path: prepared.path,
    token: prepared.noAuth ? '' : context.token,
    body: prepared.body,
  });
  const summary = summarizeCase(prepared, result);
  report.results.push(summary);
  return { summary, payload: result.payload };
}

function recordIssues(report) {
  for (const item of report.results) {
    if (item.skipped) {
      report.notes.push({
        case: item.name,
        detail: item.skipReason,
      });
      continue;
    }

    if (!item.requestCheck.documented) {
      report.issues.push({
        type: 'contract',
        case: item.name,
        endpoint: `${item.method} ${item.pathTemplate}`,
        detail: '接口文档中未找到该路径或方法。',
      });
      continue;
    }

    if (item.requestCheck.missingRequiredFields.length > 0) {
      report.issues.push({
        type: 'contract',
        case: item.name,
        endpoint: `${item.method} ${item.pathTemplate}`,
        detail: `请求缺少必填字段：${item.requestCheck.missingRequiredFields.join(', ')}`,
      });
      continue;
    }

    if (item.expectBusinessSuccess && !item.businessSuccess) {
      report.issues.push({
        type: item.reachable ? 'backend' : 'network',
        case: item.name,
        endpoint: `${item.method} ${item.pathTemplate}`,
        detail: `code=${item.code}, msg=${item.msg || '-'}`,
      });
    }
  }
}

async function main() {
  const report = {
    startedAt: new Date().toISOString(),
    mode: 'page-flow-connectivity',
    baseUrl: BASE_URL,
    account: {
      phone: PHONE,
    },
    results: [],
    issues: [],
    notes: [],
  };
  const context = {
    token: '',
    userId: '',
    countryId: '',
    firstBrandId: '',
    firstModelId: '',
    firstEffectId: '',
    firstMaterialId: '',
    firstPictureTypeId: '',
    firstStickerTypeId: '',
    firstOrderId: '',
    createdAddressId: '',
    tag: `flow-${Date.now()}`,
  };

  const login = await runCase(report, context, {
    flow: '登录流程',
    page: 'components/screens/mine/login-code-screen.tsx',
    name: '短信登录',
    method: 'POST',
    pathTemplate: '/login/sms',
    path: '/login/sms',
    noAuth: true,
    body: {
      phone: PHONE,
      smsCode: SMS_CODE,
    },
  });
  context.token = login.payload?.data?.token || '';

  if (!context.token) {
    report.issues.push({
      type: 'blocking',
      case: '短信登录',
      detail: '登录未返回 token，后续页面流程无法检查。',
    });
    report.finishedAt = new Date().toISOString();
    return report;
  }

  const userInfo = await runCase(report, context, {
    flow: '我的首页',
    page: 'features/account/repository.ts',
    name: '获取用户信息',
    method: 'GET',
    pathTemplate: '/getUserInfo',
    path: '/getUserInfo',
  });
  context.userId = String(userInfo.payload?.data?.pkId || '');
  context.countryId = String(userInfo.payload?.data?.countryId || '');

  await runCase(report, context, {
    flow: '设置/帮助',
    page: 'components/screens/mine/settings-screen.tsx',
    name: '基础设置',
    method: 'GET',
    pathTemplate: '/v1/setGeneralSetting/find',
    path: '/v1/setGeneralSetting/find',
  });
  await runCase(report, context, {
    flow: '关于我们',
    page: 'components/screens/mine/about-screen.tsx',
    name: '版本检查 Android',
    method: 'GET',
    pathTemplate: '/v1/app/version/{platform}',
    path: '/v1/app/version/2',
    expectBusinessSuccess: false,
  });

  await runCase(report, context, {
    flow: '地址管理',
    page: 'components/screens/mine/address-management-screen.tsx',
    name: '地址列表',
    method: 'POST',
    pathTemplate: '/v1/appUserAddress/findAllBySearch',
    path: '/v1/appUserAddress/findAllBySearch',
    body: {
      pageNum: 1,
      pageSize: 50,
      userId: context.userId,
    },
  });
  const saveAddress = await runCase(report, context, {
    flow: '地址管理',
    page: 'components/screens/mine/address-form-screen.tsx',
    name: '新增地址(自动回滚)',
    method: 'POST',
    pathTemplate: '/v1/appUserAddress/save',
    path: '/v1/appUserAddress/save',
    body: {
      addressType: 'home',
      country: context.countryId || undefined,
      userId: context.userId || undefined,
      province: '北京市',
      city: '北京市',
      district: '海淀区',
      detailAddress: `${context.tag}测试路1号`,
      recipient: '自动化测试',
      recipientPhone: PHONE,
      isDefault: 0,
    },
  });

  const addressPage = await runCase(report, context, {
    flow: '地址管理',
    page: 'components/screens/mine/address-management-screen.tsx',
    name: '地址分页',
    method: 'POST',
    pathTemplate: '/v1/appUserAddress/findPageBySearch',
    path: '/v1/appUserAddress/findPageBySearch',
    body: {
      pageNum: 1,
      pageSize: 100,
      userId: context.userId,
    },
  });

  if (saveAddress.summary.businessSuccess) {
    const created = extractArray(addressPage.payload?.data).find((item) =>
      String(item?.detailAddress || '').includes(context.tag)
    );
    context.createdAddressId = getId(created);
  }

  if (context.createdAddressId) {
    await runCase(report, context, {
      flow: '地址管理',
      page: 'components/screens/mine/address-form-screen.tsx',
      name: '地址详情',
      method: 'GET',
      pathTemplate: '/v1/appUserAddress/findById/{pkId}',
      path: `/v1/appUserAddress/findById/${context.createdAddressId}`,
    });
    await runCase(report, context, {
      flow: '地址管理',
      page: 'components/screens/mine/address-form-screen.tsx',
      name: '更新地址',
      method: 'POST',
      pathTemplate: '/v1/appUserAddress/update',
      path: '/v1/appUserAddress/update',
      body: {
        pkId: context.createdAddressId,
        addressType: 'home',
        country: context.countryId || undefined,
        userId: context.userId || undefined,
        province: '北京市',
        city: '北京市',
        district: '海淀区',
        detailAddress: `${context.tag}测试路2号`,
        recipient: '自动化测试改',
        recipientPhone: PHONE,
        isDefault: 0,
      },
    });
    await runCase(report, context, {
      flow: '地址管理',
      page: 'components/screens/mine/address-management-screen.tsx',
      name: '删除地址(回滚)',
      method: 'POST',
      pathTemplate: '/v1/appUserAddress/deleteById/{pkId}',
      path: `/v1/appUserAddress/deleteById/${context.createdAddressId}`,
    });
  } else {
    report.notes.push({
      case: '地址管理',
      detail: '新增地址后未在分页结果中定位到测试地址，跳过详情/更新/删除回滚。',
    });
  }

  const brand = await runCase(report, context, {
    flow: '选机型',
    page: 'components/screens/craft/select-device-model-screen.tsx',
    name: '品牌列表',
    method: 'POST',
    pathTemplate: '/v1/bizBrand/findAllBySearch',
    path: '/v1/bizBrand/findAllBySearch',
    body: {
      pageNum: 1,
      pageSize: 100,
    },
  });
  context.firstBrandId = getId(pickFirst(brand.payload?.data));

  const model = await runCase(report, context, {
    flow: '选机型',
    page: 'components/screens/craft/select-device-model-screen.tsx',
    name: '型号列表',
    method: 'POST',
    pathTemplate: '/v1/bizModel/findAllBySearch',
    path: '/v1/bizModel/findAllBySearch',
    body: {
      pageNum: 1,
      pageSize: 300,
      brandId: context.firstBrandId || undefined,
    },
  });
  context.firstModelId = getId(pickFirst(model.payload?.data));

  const effect = await runCase(report, context, {
    flow: '选择效果',
    page: 'components/screens/craft/select-effect-screen.tsx',
    name: '工艺列表',
    method: 'POST',
    pathTemplate: '/v1/bizPrintEffect/findAllBySearch',
    path: '/v1/bizPrintEffect/findAllBySearch',
    body: {
      pageNum: 1,
      pageSize: 100,
      isShow: 1,
    },
  });
  context.firstEffectId = getId(pickFirst(effect.payload?.data));

  if (context.firstEffectId) {
    await runCase(report, context, {
      flow: '选择效果',
      page: 'features/catalog/repository.ts',
      name: '工艺详情',
      method: 'GET',
      pathTemplate: '/v1/bizPrintEffect/findById/{pkId}',
      path: `/v1/bizPrintEffect/findById/${context.firstEffectId}`,
    });
  }

  const material = await runCase(report, context, {
    flow: '选择材质',
    page: 'components/screens/craft/select-material-screen.tsx',
    name: '材质列表',
    method: 'POST',
    pathTemplate: '/v1/bizPhoneCase/findAllBySearch',
    path: '/v1/bizPhoneCase/findAllBySearch',
    body: {
      pageNum: 1,
      pageSize: 100,
      isShow: 1,
    },
  });
  context.firstMaterialId = getId(pickFirst(material.payload?.data));

  if (context.firstMaterialId) {
    await runCase(report, context, {
      flow: '选择材质',
      page: 'features/catalog/repository.ts',
      name: '材质详情',
      method: 'GET',
      pathTemplate: '/v1/bizPhoneCase/findById/{pkId}',
      path: `/v1/bizPhoneCase/findById/${context.firstMaterialId}`,
    });
  }

  const pictureType = await runCase(report, context, {
    flow: 'DIY编辑器素材',
    page: 'components/diy-editor/panels/diy-editor-panels.tsx',
    name: '图片分类',
    method: 'POST',
    pathTemplate: '/v1/bizPictureType/findAllBySearch',
    path: '/v1/bizPictureType/findAllBySearch',
    body: {
      pageNum: 1,
      pageSize: 100,
    },
  });
  context.firstPictureTypeId = getId(pickFirst(pictureType.payload?.data));

  await runCase(report, context, {
    flow: 'DIY编辑器素材',
    page: 'components/diy-editor/panels/diy-editor-panels.tsx',
    name: '图片分页',
    method: 'POST',
    pathTemplate: '/v1/bizPicture/findPageBySearch',
    path: '/v1/bizPicture/findPageBySearch',
    body: {
      pageNum: 1,
      pageSize: 20,
      pictureTypeId: context.firstPictureTypeId || undefined,
    },
  });

  const stickerType = await runCase(report, context, {
    flow: 'DIY编辑器素材',
    page: 'components/diy-editor/panels/diy-editor-panels.tsx',
    name: '贴纸分类',
    method: 'POST',
    pathTemplate: '/v1/bizStickerType/findAllBySearch',
    path: '/v1/bizStickerType/findAllBySearch',
    body: {
      pageNum: 1,
      pageSize: 100,
    },
  });
  context.firstStickerTypeId = getId(pickFirst(stickerType.payload?.data));

  await runCase(report, context, {
    flow: 'DIY编辑器素材',
    page: 'components/diy-editor/panels/diy-editor-panels.tsx',
    name: '贴纸分页',
    method: 'POST',
    pathTemplate: '/v1/bizSticker/findPageBySearch',
    path: '/v1/bizSticker/findPageBySearch',
    body: {
      pageNum: 1,
      pageSize: 20,
      stickerTypeId: context.firstStickerTypeId || undefined,
    },
  });

  await runCase(report, context, {
    flow: '抠图/上传',
    page: 'features/diy-editor/repository.ts',
    name: '安全上传URL',
    method: 'POST',
    pathTemplate: '/secureImageUploadUrl',
    path: '/secureImageUploadUrl',
    body: {
      objectName: [`debug/${context.tag}.png`],
      contentType: ['image/png'],
    },
  });
  await runCase(report, context, {
    flow: '抠图/上传',
    page: 'features/diy-editor/repository.ts',
    name: '抠图记录列表',
    method: 'POST',
    pathTemplate: '/v1/appUserCutoutImg/findAllBySearch',
    path: '/v1/appUserCutoutImg/findAllBySearch',
    body: {
      pageNum: 1,
      pageSize: 20,
      orderId: '1',
    },
  });

  const orders = await runCase(report, context, {
    flow: '订单',
    page: 'components/screens/order/my-orders-screen.tsx',
    name: '订单列表',
    method: 'POST',
    pathTemplate: '/v1/ordOrder/findPageBySearch',
    path: '/v1/ordOrder/findPageBySearch',
    body: {
      pageNum: 1,
      pageSize: 20,
      userId: context.userId,
    },
  });
  context.firstOrderId = getId(pickFirst(orders.payload?.data));

  if (context.firstOrderId) {
    await runCase(report, context, {
      flow: '订单',
      page: 'components/screens/order/order-detail-screen.tsx',
      name: '订单详情',
      method: 'GET',
      pathTemplate: '/v1/ordOrder/findById/{pkId}',
      path: `/v1/ordOrder/findById/${context.firstOrderId}`,
    });
  }

  await runCase(report, context, {
    flow: '订单评价',
    page: 'components/screens/order/order-review-screen.tsx',
    name: '订单评价分页',
    method: 'POST',
    pathTemplate: '/v1/ordOrderReview/findPageBySearch',
    path: '/v1/ordOrderReview/findPageBySearch',
    body: {
      pageNum: 1,
      pageSize: 20,
      orderId: context.firstOrderId || '1',
    },
  });

  await runCase(report, context, {
    flow: '优惠券',
    page: 'components/screens/mine/coupons-screen.tsx',
    name: '优惠券分页',
    method: 'POST',
    pathTemplate: '/v1/ordCoupon/findPageBySearch',
    path: '/v1/ordCoupon/findPageBySearch',
    body: {
      pageNum: 1,
      pageSize: 20,
      userId: context.userId,
    },
  });

  await runCase(report, context, {
    flow: '我的设计',
    page: 'components/screens/craft/select-craft-screen.tsx',
    name: '我的设计分页',
    method: 'POST',
    pathTemplate: '/v1/appUserDesign/findPageBySearch',
    path: '/v1/appUserDesign/findPageBySearch',
    body: {
      pageNum: 1,
      pageSize: 20,
    },
  });

  await runCase(report, context, {
    flow: '热门作品',
    page: 'components/screens/tabs/hot-screen.tsx',
    name: '热门作品分页',
    method: 'POST',
    pathTemplate: '/v1/bizPopularDesign/findPageBySearch',
    path: '/v1/bizPopularDesign/findPageBySearch',
    body: {
      pageNum: 1,
      pageSize: 20,
    },
  });
  await runCase(report, context, {
    flow: '热门作品',
    page: 'components/screens/tabs/hot-screen.tsx',
    name: '热门标签',
    method: 'POST',
    pathTemplate: '/v1/bizPopularDesignTag/findAllBySearch',
    path: '/v1/bizPopularDesignTag/findAllBySearch',
    body: {
      pageNum: 1,
      pageSize: 50,
    },
  });

  await runCase(report, context, {
    flow: '缺少机型',
    page: 'components/screens/craft/missing-device-model-screen.tsx',
    name: '缺少机型登记',
    method: 'POST',
    pathTemplate: '/v1/appUserPhoneModel/save',
    path: '/v1/appUserPhoneModel/save',
    body: {
      isNotice: 1,
      phoneBrand: '自动化品牌',
      phoneModel: `型号${Date.now().toString().slice(-6)}`,
    },
  });

  await runCase(report, context, {
    flow: '帮助反馈',
    page: 'components/screens/mine/help-feedback-screen.tsx',
    name: '意见反馈保存',
    method: 'POST',
    pathTemplate: '/v1/appUserFeedback/save',
    path: '/v1/appUserFeedback/save',
    body: {
      feedback: `自动化连通性检查-${context.tag}`,
      contact: PHONE,
    },
  });

  await runCase(report, context, {
    flow: '高风险动作',
    page: 'components/screens/order/order-detail-screen.tsx',
    name: '支付/取消/确认收货/删除订单',
    method: 'POST',
    pathTemplate: '/v1/ordOrder/pay/{id}',
    path: '/v1/ordOrder/pay/1',
    skipped: true,
    skipReason: '高风险动作会改变订单或拉起支付，本轮只检查查询链路。',
  });
  await runCase(report, context, {
    flow: '高风险动作',
    page: 'components/screens/mine/account-deletion-screen.tsx',
    name: '账号注销',
    method: 'GET',
    pathTemplate: '/userOff',
    path: '/userOff',
    skipped: true,
    skipReason: '账号注销会改变测试账号状态，本轮跳过。',
  });
  await runCase(report, context, {
    flow: '微信',
    page: 'components/screens/mine/login-screen.tsx',
    name: '微信登录/绑定',
    method: 'POST',
    pathTemplate: '/login/wechat',
    path: '/login/wechat',
    skipped: true,
    skipReason: '需要真实微信授权 code，脚本侧无法无损自动化。',
  });

  recordIssues(report);
  report.finishedAt = new Date().toISOString();
  return report;
}

main()
  .then((report) => {
    if (!fs.existsSync(OUT_DIR)) {
      fs.mkdirSync(OUT_DIR, { recursive: true });
    }

    const outputFile = path.join(OUT_DIR, '2026-05-03-api-page-flow-connectivity-check.json');
    fs.writeFileSync(outputFile, JSON.stringify(report, null, 2), 'utf8');
    console.log(outputFile);
    console.log(
      JSON.stringify(
        {
          total: report.results.length,
          ok: report.results.filter((item) => item.ok).length,
          issueCount: report.issues.length,
          skipped: report.results.filter((item) => item.skipped).length,
        },
        null,
        2
      )
    );
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
