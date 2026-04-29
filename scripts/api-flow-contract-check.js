const fs = require('fs');
const path = require('path');

const PHONE = '13100000001';
const SMS_CODE = '1111';
const ROOT = process.cwd();
const OPENAPI_FILE = path.join(ROOT, '接口文档.openapi.json');
const ENV_FILE = path.join(ROOT, '.env.development');

function readEnvValue(name) {
  if (!fs.existsSync(ENV_FILE)) {
    return '';
  }

  const raw = fs.readFileSync(ENV_FILE, 'utf8');
  const line = raw
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`));

  if (!line) {
    return '';
  }

  return line.slice(name.length + 1).trim();
}

const BASE_URL = readEnvValue('EXPO_PUBLIC_API_BASE_URL') || 'http://8.141.81.252:8098';
const openapi = JSON.parse(fs.readFileSync(OPENAPI_FILE, 'utf8'));
const SUCCESS_CODE = '10000';
const EXCLUDED_STRESS_PATHS = new Set(['/v1/ordCoupon/findPageBySearch', '/bind/wx', '/login/wechat']);
const NON_UI_BACKEND_CALLBACK_PATHS = new Set(['/v1/ordOrder/payNotify']);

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
  if (!ref || typeof ref !== 'string') {
    return null;
  }

  const prefix = '#/components/schemas/';
  if (!ref.startsWith(prefix)) {
    return null;
  }

  const name = ref.slice(prefix.length);
  return openapi.components?.schemas?.[name] ?? null;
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
      (merged, part) => {
        const resolved = resolveSchema(part);
        if (!resolved || typeof resolved !== 'object') {
          return merged;
        }

        return {
          ...merged,
          ...resolved,
          properties: {
            ...(merged.properties || {}),
            ...(resolved.properties || {}),
          },
          required: [...new Set([...(merged.required || []), ...(resolved.required || [])])],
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

function schemaKeys(schema) {
  return Object.keys(schema?.properties || {});
}

function extractDataSchema(pathTemplate, method) {
  const operation = getOperation(pathTemplate, method);
  const responseSchema =
    operation?.responses?.['200']?.content?.['application/json']?.schema ||
    operation?.responses?.['200']?.content?.['*/*']?.schema;
  const resolvedResponse = resolveSchema(responseSchema);
  const dataSchema = resolvedResponse?.properties?.data;

  return resolveSchema(dataSchema);
}

function pickSampleData(data) {
  if (Array.isArray(data)) {
    return data[0] ?? null;
  }

  if (data && typeof data === 'object') {
    const keys = ['list', 'records', 'rows', 'items', 'data'];
    for (const key of keys) {
      const value = data[key];
      if (Array.isArray(value)) {
        return value[0] ?? null;
      }
    }
  }

  return data;
}

function compareRequest(pathTemplate, method, body) {
  const operation = getOperation(pathTemplate, method);
  const requestSchema = resolveSchema(operation?.requestBody?.content?.['application/json']?.schema);
  const expectedFields = schemaKeys(requestSchema);
  const requiredFields = Array.isArray(requestSchema?.required) ? requestSchema.required : [];
  const actualFields = body && typeof body === 'object' ? Object.keys(body) : [];

  return {
    expectedFields,
    requiredFields,
    actualFields,
    missingRequiredFields: requiredFields.filter((field) => !actualFields.includes(field)),
    extraFields: actualFields.filter((field) => !expectedFields.includes(field)),
  };
}

function compareResponse(pathTemplate, method, payload) {
  const dataSchema = extractDataSchema(pathTemplate, method);
  const expectedDataFields =
    dataSchema?.type === 'array' || dataSchema?.items
      ? schemaKeys(resolveSchema(dataSchema?.items))
      : schemaKeys(dataSchema);
  const sampleData = pickSampleData(payload?.data);
  const actualDataFields = sampleData && typeof sampleData === 'object' ? Object.keys(sampleData) : [];

  return {
    expectedDataFields,
    actualDataFields,
    undocumentedDataFields: actualDataFields.filter((field) => !expectedDataFields.includes(field)),
    missingDataFields: expectedDataFields.filter((field) => !actualDataFields.includes(field)),
  };
}

async function httpRequest({ method, path, token, body, rawBody, headers: customHeaders }) {
  const headers = {
    Accept: 'application/json',
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (token) {
    headers.Authorization = token;
  }

  if (customHeaders && typeof customHeaders === 'object') {
    Object.assign(headers, customHeaders);
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
  });

  const text = await response.text();
  let json = null;

  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = {
      raw: text,
    };
  }

  return {
    httpStatus: response.status,
    payload: json,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function shouldRetryRequest(error) {
  if (!error) {
    return false;
  }

  const code = error?.cause?.code || error?.code;
  const message = String(error?.message || '');
  return code === 'UND_ERR_SOCKET' || message.includes('fetch failed');
}

async function httpRequestWithRetry(input, options = {}) {
  const maxAttempts = options.maxAttempts ?? 3;
  const retryDelayMs = options.retryDelayMs ?? 400;
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await httpRequest(input);
    } catch (error) {
      lastError = error;

      if (!shouldRetryRequest(error) || attempt >= maxAttempts) {
        throw error;
      }

      await sleep(retryDelayMs * attempt);
    }
  }

  throw lastError;
}

function summarizeCase(caseItem, requestCheck, responseCheck, resultPayload) {
  const isBusinessSuccess = isSuccessCode(resultPayload?.code);

  return {
    name: caseItem.name,
    uiEntry: caseItem.uiEntry,
    method: caseItem.method,
    pathTemplate: caseItem.pathTemplate,
    path: caseItem.path,
    httpStatus: caseItem.httpStatus,
    code: resultPayload?.code,
    msg: resultPayload?.msg,
    status: resultPayload?.status,
    isBusinessSuccess,
    expectSuccess: caseItem.expectSuccess !== false,
    requestCheck,
    responseCheck,
    requestBody: caseItem.body,
    responseDataPreview: pickSampleData(resultPayload?.data),
  };
}

async function run() {
  const report = {
    startedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    successRule: "code === 10000 || code === '10000'",
    account: {
      phone: PHONE,
    },
    results: [],
    issues: [],
    notes: [],
  };

  let token = '';
  let userInfoData = null;
  let createdAddressId = '';
  let firstBrandId = '';
  let firstEffectId = '';
  let firstMaterialId = '';
  let firstPictureTypeId = '';
  let firstStickerTypeId = '';
  const nicknameRollback = '测试2';
  const testTag = `联调${Date.now()}`;

  async function refreshAuthToken(reasonCaseName) {
    const relogin = await httpRequestWithRetry({
      method: 'POST',
      path: '/login/sms',
      body: {
        phone: PHONE,
        smsCode: SMS_CODE,
      },
    });
    const reloginToken = relogin.payload?.data?.token || '';
    if (!isSuccessCode(relogin.payload?.code) || !reloginToken) {
      report.issues.push({
        type: 'blocking',
        case: reasonCaseName,
        detail: `触发3005后自动重登失败：code=${relogin.payload?.code}, msg=${relogin.payload?.msg}`,
      });
      return '';
    }

    report.notes.push({
      case: reasonCaseName,
      detail: '触发3005后已自动重新登录并继续测试。',
    });
    token = reloginToken;
    return reloginToken;
  }

  async function runCase(input) {
    let requestInput = {
      ...input,
    };
    let result;
    try {
      result = await httpRequestWithRetry(requestInput);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      result = {
        httpStatus: 0,
        payload: {
          code: 'NETWORK_ERROR',
          msg: errorMessage,
          status: false,
        },
      };
      report.notes.push({
        case: input.name,
        detail: `请求失败（已重试）：${errorMessage}`,
      });
    }

    if (normalizeCode(result.payload?.code) === '3005' && requestInput.token) {
      const reloginToken = await refreshAuthToken(input.name);
      if (reloginToken) {
        requestInput = {
          ...requestInput,
          token: reloginToken,
        };
        result = await httpRequest(requestInput);
      }
    }

    const requestCheck = compareRequest(input.pathTemplate, input.method, input.body);
    const responseCheck = compareResponse(input.pathTemplate, input.method, result.payload);
    const summary = summarizeCase(
      {
        ...requestInput,
        httpStatus: result.httpStatus,
      },
      requestCheck,
      responseCheck,
      result.payload
    );

    report.results.push(summary);
    return {
      summary,
      payload: result.payload,
    };
  }

  const loginSmsCodeCase = await runCase({
    name: '发送短信验证码',
    uiEntry: 'components/screens/mine/phone-login-screen.tsx',
    method: 'POST',
    pathTemplate: '/send/sms',
    path: '/send/sms',
    body: {
      phone: PHONE,
    },
  });

  if (!loginSmsCodeCase.summary.isBusinessSuccess) {
    report.issues.push({
      type: 'blocking',
      case: loginSmsCodeCase.summary.name,
      detail: `发送验证码失败：code=${loginSmsCodeCase.summary.code}, msg=${loginSmsCodeCase.summary.msg}`,
    });
  }

  const loginCase = await runCase({
    name: '短信登录',
    uiEntry: 'components/screens/mine/login-code-screen.tsx',
    method: 'POST',
    pathTemplate: '/login/sms',
    path: '/login/sms',
    body: {
      phone: PHONE,
      smsCode: SMS_CODE,
    },
  });

  token = loginCase.payload?.data?.token || '';
  if (!token) {
    report.issues.push({
      type: 'blocking',
      case: loginCase.summary.name,
      detail: '登录返回成功但缺少 token，后续流程中止。',
    });
    report.finishedAt = new Date().toISOString();
    return report;
  }

  const userInfoCase = await runCase({
    name: '获取用户信息',
    uiEntry: 'features/account/repository.ts',
    method: 'GET',
    pathTemplate: '/getUserInfo',
    path: '/getUserInfo',
    token,
  });
  userInfoData = userInfoCase.payload?.data || {};
  const userId = userInfoData?.pkId ? String(userInfoData.pkId) : '';
  const countryId = userInfoData?.countryId ? String(userInfoData.countryId) : '';

  await runCase({
    name: '检查版本(iOS)',
    uiEntry: 'components/screens/mine/about-screen.tsx',
    method: 'GET',
    pathTemplate: '/v1/app/version/{platform}',
    path: '/v1/app/version/1',
    token,
  });

  await runCase({
    name: '检查版本(Android)',
    uiEntry: 'components/screens/mine/about-screen.tsx',
    method: 'GET',
    pathTemplate: '/v1/app/version/{platform}',
    path: '/v1/app/version/2',
    token,
  });

  await runCase({
    name: '更新用户昵称(联调写入)',
    uiEntry: 'features/account/repository.ts',
    method: 'POST',
    pathTemplate: '/v1/appUser/update',
    path: '/v1/appUser/update',
    token,
    body: {
      userName: `${nicknameRollback}_${testTag}`,
    },
  });

  const bindPhoneCase = await runCase({
    name: '绑定手机号',
    uiEntry: 'components/screens/mine/set-phone-screen.tsx',
    method: 'POST',
    pathTemplate: '/bind/phone',
    path: '/bind/phone',
    token,
    body: {
      phone: PHONE,
      smsCode: SMS_CODE,
    },
    expectSuccess: false,
  });

  if (!bindPhoneCase.summary.isBusinessSuccess) {
    report.notes.push({
      case: bindPhoneCase.summary.name,
      detail: `当前账号绑定手机号返回失败：code=${bindPhoneCase.summary.code}, msg=${bindPhoneCase.summary.msg}`,
    });
  }

  await runCase({
    name: '地址列表(全量)',
    uiEntry: 'components/screens/mine/address-management-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/appUserAddress/findAllBySearch',
    path: '/v1/appUserAddress/findAllBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 50,
      userId,
    },
  });

  const saveAddressCase = await runCase({
    name: '新增地址',
    uiEntry: 'components/screens/mine/address-form-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/appUserAddress/save',
    path: '/v1/appUserAddress/save',
    token,
    body: {
      addressType: 'home',
      country: countryId,
      userId,
      province: '北京市',
      city: '北京市',
      district: '海淀区',
      detailAddress: `${testTag}测试路1号`,
      recipient: '联调测试',
      recipientPhone: PHONE,
      isDefault: 0,
    },
  });

  const pageAddressCase = await runCase({
    name: '地址分页',
    uiEntry: 'components/screens/mine/address-management-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/appUserAddress/findPageBySearch',
    path: '/v1/appUserAddress/findPageBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 100,
      userId,
    },
  });

  if (saveAddressCase.summary.isBusinessSuccess) {
    const listData =
      pageAddressCase.payload?.data?.list ||
      pageAddressCase.payload?.data?.records ||
      pageAddressCase.payload?.data?.rows ||
      [];
    const hit = Array.isArray(listData)
      ? listData.find((item) => String(item?.detailAddress || '').includes(testTag))
      : null;
    createdAddressId = hit?.pkId ? String(hit.pkId) : '';
  }

  if (createdAddressId) {
    await runCase({
      name: '地址详情',
      uiEntry: 'components/screens/mine/address-form-screen.tsx',
      method: 'GET',
      pathTemplate: '/v1/appUserAddress/findById/{pkId}',
      path: `/v1/appUserAddress/findById/${createdAddressId}`,
      token,
    });

    await runCase({
      name: '更新地址',
      uiEntry: 'components/screens/mine/address-form-screen.tsx',
      method: 'POST',
      pathTemplate: '/v1/appUserAddress/update',
      path: '/v1/appUserAddress/update',
      token,
      body: {
        pkId: createdAddressId,
        addressType: 'home',
        country: countryId,
        userId,
        province: '北京市',
        city: '北京市',
        district: '海淀区',
        detailAddress: `${testTag}测试路2号`,
        recipient: '联调测试改',
        recipientPhone: PHONE,
        isDefault: 0,
      },
    });

    await runCase({
      name: '删除地址',
      uiEntry: 'components/screens/mine/address-management-screen.tsx',
      method: 'POST',
      pathTemplate: '/v1/appUserAddress/deleteById/{pkId}',
      path: `/v1/appUserAddress/deleteById/${createdAddressId}`,
      token,
    });
  } else {
    report.notes.push({
      case: '新增地址',
      detail: '新增后未能在分页列表定位到刚写入记录，跳过 findById/update/delete。',
    });
  }

  await runCase({
    name: '缺少机型登记',
    uiEntry: 'components/screens/craft/missing-device-model-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/appUserPhoneModel/save',
    path: '/v1/appUserPhoneModel/save',
    token,
    body: {
      isNotice: 1,
      phoneBrand: '联调品牌',
      phoneModel: `联调型号-${testTag}`,
    },
  });

  const brandCase = await runCase({
    name: '品牌列表',
    uiEntry: 'components/screens/craft/select-device-model-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/bizBrand/findAllBySearch',
    path: '/v1/bizBrand/findAllBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
    },
  });

  if (Array.isArray(brandCase.payload?.data) && brandCase.payload.data.length > 0) {
    firstBrandId = String(brandCase.payload.data[0].pkId || '');
  }

  await runCase({
    name: '型号列表(按品牌)',
    uiEntry: 'components/screens/craft/select-device-model-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/bizModel/findAllBySearch',
    path: '/v1/bizModel/findAllBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 30,
      brandId: firstBrandId || undefined,
      isShow: 1,
    },
  });

  const effectCase = await runCase({
    name: '工艺列表',
    uiEntry: 'components/screens/craft/select-effect-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/bizPrintEffect/findAllBySearch',
    path: '/v1/bizPrintEffect/findAllBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
      isShow: 1,
    },
  });

  if (Array.isArray(effectCase.payload?.data) && effectCase.payload.data.length > 0) {
    firstEffectId = String(effectCase.payload.data[0].pkId || '');
  }

  if (firstEffectId) {
    await runCase({
      name: '工艺详情',
      uiEntry: 'features/catalog/repository.ts',
      method: 'GET',
      pathTemplate: '/v1/bizPrintEffect/findById/{pkId}',
      path: `/v1/bizPrintEffect/findById/${firstEffectId}`,
      token,
    });
  }

  const materialCase = await runCase({
    name: '材质列表',
    uiEntry: 'components/screens/craft/select-material-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/bizPhoneCase/findAllBySearch',
    path: '/v1/bizPhoneCase/findAllBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
      isShow: 1,
    },
  });

  if (Array.isArray(materialCase.payload?.data) && materialCase.payload.data.length > 0) {
    firstMaterialId = String(materialCase.payload.data[0].pkId || '');
  }

  if (firstMaterialId) {
    await runCase({
      name: '材质详情',
      uiEntry: 'features/catalog/repository.ts',
      method: 'GET',
      pathTemplate: '/v1/bizPhoneCase/findById/{pkId}',
      path: `/v1/bizPhoneCase/findById/${firstMaterialId}`,
      token,
    });
  }

  const pictureTypeAllCase = await runCase({
    name: '图片分类列表',
    uiEntry: 'components/diy-editor/panels/diy-editor-panels.tsx',
    method: 'POST',
    pathTemplate: '/v1/bizPictureType/findAllBySearch',
    path: '/v1/bizPictureType/findAllBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
    },
  });

  if (Array.isArray(pictureTypeAllCase.payload?.data) && pictureTypeAllCase.payload.data.length > 0) {
    firstPictureTypeId = String(pictureTypeAllCase.payload.data[0].pkId || '');
  }

  await runCase({
    name: '图片分类分页',
    uiEntry: 'components/diy-editor/panels/diy-editor-panels.tsx',
    method: 'POST',
    pathTemplate: '/v1/bizPictureType/findPageBySearch',
    path: '/v1/bizPictureType/findPageBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
    },
  });

  await runCase({
    name: '图片分页',
    uiEntry: 'components/diy-editor/panels/diy-editor-panels.tsx',
    method: 'POST',
    pathTemplate: '/v1/bizPicture/findPageBySearch',
    path: '/v1/bizPicture/findPageBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
      pictureTypeId: firstPictureTypeId || undefined,
    },
  });

  const stickerTypeAllCase = await runCase({
    name: '贴纸分类列表',
    uiEntry: 'components/diy-editor/panels/diy-editor-panels.tsx',
    method: 'POST',
    pathTemplate: '/v1/bizStickerType/findAllBySearch',
    path: '/v1/bizStickerType/findAllBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
    },
  });

  if (Array.isArray(stickerTypeAllCase.payload?.data) && stickerTypeAllCase.payload.data.length > 0) {
    firstStickerTypeId = String(stickerTypeAllCase.payload.data[0].pkId || '');
  }

  await runCase({
    name: '贴纸分类分页',
    uiEntry: 'components/diy-editor/panels/diy-editor-panels.tsx',
    method: 'POST',
    pathTemplate: '/v1/bizStickerType/findPageBySearch',
    path: '/v1/bizStickerType/findPageBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
    },
  });

  await runCase({
    name: '贴纸分页',
    uiEntry: 'components/diy-editor/panels/diy-editor-panels.tsx',
    method: 'POST',
    pathTemplate: '/v1/bizSticker/findPageBySearch',
    path: '/v1/bizSticker/findPageBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
      stickerTypeId: firstStickerTypeId || undefined,
    },
  });

  await runCase({
    name: '抠图记录列表',
    uiEntry: 'features/diy-editor/repository.ts',
    method: 'POST',
    pathTemplate: '/v1/appUserCutoutImg/findAllBySearch',
    path: '/v1/appUserCutoutImg/findAllBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
      orderId: '1',
    },
  });

  await runCase({
    name: '抠图记录保存(直传URL)',
    uiEntry: 'features/diy-editor/repository.ts',
    method: 'POST',
    pathTemplate: '/v1/appUserCutoutImg/save',
    path: '/v1/appUserCutoutImg/save',
    token,
    body: {
      uploadImg: 'https://example.com/source.png',
      cutoutImg: 'https://example.com/cutout.png',
    },
    expectSuccess: false,
  });

  await runCase({
    name: '抠图记录删除(样例ID)',
    uiEntry: 'features/diy-editor/repository.ts',
    method: 'POST',
    pathTemplate: '/v1/appUserCutoutImg/deleteById/{pkId}',
    path: '/v1/appUserCutoutImg/deleteById/1',
    token,
    expectSuccess: false,
  });

  const formData = new FormData();
  formData.append('file', new Blob([Buffer.from('test-image')], { type: 'image/png' }), `${testTag}.png`);
  await runCase({
    name: '抠图记录保存(文件上传)',
    uiEntry: 'features/diy-editor/repository.ts',
    method: 'POST',
    pathTemplate: '/v1/appUserCutoutImg/saveByFile',
    path: '/v1/appUserCutoutImg/saveByFile',
    token,
    rawBody: formData,
    expectSuccess: false,
  });

  await runCase({
    name: '退款申请保存(最小请求)',
    uiEntry: 'features/order/repository.ts',
    method: 'POST',
    pathTemplate: '/v1/appUserRefundApply/save',
    path: '/v1/appUserRefundApply/save',
    token,
    body: {
      orderId: 1,
      refundReason: '无法使用/少用/错用优惠券',
    },
    expectSuccess: false,
  });

  await runCase({
    name: '订单列表分页',
    uiEntry: 'components/screens/order/my-orders-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/ordOrder/findPageBySearch',
    path: '/v1/ordOrder/findPageBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
      userId,
    },
    expectSuccess: true,
  });

  await runCase({
    name: '订单评价分页',
    uiEntry: 'components/screens/order/order-detail-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/ordOrderReview/findPageBySearch',
    path: '/v1/ordOrderReview/findPageBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
      orderId: '1',
    },
  });

  await runCase({
    name: '订单评价详情(样例ID)',
    uiEntry: 'components/screens/order/order-detail-screen.tsx',
    method: 'GET',
    pathTemplate: '/v1/ordOrderReview/findById/{pkId}',
    path: '/v1/ordOrderReview/findById/1',
    token,
  });

  await runCase({
    name: '订单保存(最小请求)',
    uiEntry: 'components/screens/order/order-confirm-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/ordOrder/save',
    path: '/v1/ordOrder/save',
    token,
    body: {
      userId,
      phoneCaseId: firstMaterialId || '1',
      printEffectId: firstEffectId || '1',
      brandId: firstBrandId || '1',
      modelId: '1',
      orderStatus: '1',
    },
    expectSuccess: false,
  });

  await runCase({
    name: '订单详情(样例ID)',
    uiEntry: 'components/screens/order/order-detail-screen.tsx',
    method: 'GET',
    pathTemplate: '/v1/ordOrder/findById/{pkId}',
    path: '/v1/ordOrder/findById/1',
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '订单支付(样例ID)',
    uiEntry: 'components/screens/order/order-detail-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/ordOrder/pay/{id}',
    path: '/v1/ordOrder/pay/1',
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '订单取消(样例ID)',
    uiEntry: 'components/screens/order/order-detail-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/ordOrder/cancel/{pkId}',
    path: '/v1/ordOrder/cancel/1',
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '订单支付回调(样例)',
    uiEntry: '后端回调（非页面）',
    method: 'POST',
    pathTemplate: '/v1/ordOrder/payNotify',
    path: '/v1/ordOrder/payNotify',
    token,
    body: {
      id: '1',
      tradeNo: `debug-${testTag}`,
      payAmount: 0.01,
      payStatus: 'SUCCESS',
    },
    expectSuccess: false,
  });

  await runCase({
    name: '订单评价保存(最小请求)',
    uiEntry: 'components/screens/order/order-detail-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/ordOrderReview/save',
    path: '/v1/ordOrderReview/save',
    token,
    body: {},
    expectSuccess: false,
  });

  await runCase({
    name: '优惠券分页',
    uiEntry: 'components/screens/mine/coupons-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/ordCoupon/findPageBySearch',
    path: '/v1/ordCoupon/findPageBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
      userId,
    },
    expectSuccess: false,
  });
  report.notes.push({
    case: '优惠券分页',
    detail: '按当前联调范围，优惠券接口仅做字段对齐，不纳入压测失败统计。',
  });

  await runCase({
    name: '系统配置',
    uiEntry: 'components/screens/mine/settings-screen.tsx',
    method: 'GET',
    pathTemplate: '/v1/setGeneralSetting/find',
    path: '/v1/setGeneralSetting/find',
    token,
  });

  await runCase({
    name: '我的设计-全量',
    uiEntry: 'components/screens/craft/select-craft-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/appUserDesign/findAllBySearch',
    path: '/v1/appUserDesign/findAllBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
    },
  });

  await runCase({
    name: '我的设计-分页',
    uiEntry: 'components/screens/craft/select-craft-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/appUserDesign/findPageBySearch',
    path: '/v1/appUserDesign/findPageBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
    },
  });

  await runCase({
    name: '我的设计-详情(样例ID)',
    uiEntry: 'components/screens/craft/select-craft-screen.tsx',
    method: 'GET',
    pathTemplate: '/v1/appUserDesign/findById/{pkId}',
    path: '/v1/appUserDesign/findById/1',
    token,
  });

  await runCase({
    name: '我的设计-删除(样例ID)',
    uiEntry: 'components/screens/craft/select-craft-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/appUserDesign/deleteById/{pkId}',
    path: '/v1/appUserDesign/deleteById/1',
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '热门设计-分页',
    uiEntry: '待接入',
    method: 'POST',
    pathTemplate: '/v1/bizPopularDesign/findPageBySearch',
    path: '/v1/bizPopularDesign/findPageBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
    },
    expectSuccess: false,
  });

  await runCase({
    name: '热门设计-详情(样例ID)',
    uiEntry: '待接入',
    method: 'GET',
    pathTemplate: '/v1/bizPopularDesign/findById/{pkId}',
    path: '/v1/bizPopularDesign/findById/1',
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '热门标签-全量',
    uiEntry: '待接入',
    method: 'POST',
    pathTemplate: '/v1/bizPopularDesignTag/findAllBySearch',
    path: '/v1/bizPopularDesignTag/findAllBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
    },
  });

  await runCase({
    name: '热门标签-分页',
    uiEntry: '待接入',
    method: 'POST',
    pathTemplate: '/v1/bizPopularDesignTag/findPageBySearch',
    path: '/v1/bizPopularDesignTag/findPageBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
    },
  });

  await runCase({
    name: '热门标签-详情(样例ID)',
    uiEntry: '待接入',
    method: 'GET',
    pathTemplate: '/v1/bizPopularDesignTag/findById/{pkId}',
    path: '/v1/bizPopularDesignTag/findById/1',
    token,
    expectSuccess: false,
  });

  const tagName = `联调标签-${testTag}`;
  const tagSaveCase = await runCase({
    name: '热门标签-新增',
    uiEntry: '待接入',
    method: 'POST',
    pathTemplate: '/v1/bizPopularDesignTag/save',
    path: '/v1/bizPopularDesignTag/save',
    token,
    body: {
      tagName,
      isShow: '1',
      sort: 1,
    },
  });
  let createdTagId = tagSaveCase.payload?.data ? String(tagSaveCase.payload.data) : '';

  if (!createdTagId) {
    const tagListCase = await runCase({
      name: '热门标签-新增后查询',
      uiEntry: '待接入',
      method: 'POST',
      pathTemplate: '/v1/bizPopularDesignTag/findAllBySearch',
      path: '/v1/bizPopularDesignTag/findAllBySearch',
      token,
      body: {
        pageNum: 1,
        pageSize: 50,
      },
    });

    const tagList = Array.isArray(tagListCase.payload?.data) ? tagListCase.payload.data : [];
    const hit = tagList.find((item) => String(item?.tagName || '') === tagName);
    createdTagId = hit?.pkId ? String(hit.pkId) : '';
  }

  if (createdTagId) {
    await runCase({
      name: '热门标签-更新',
      uiEntry: '待接入',
      method: 'POST',
      pathTemplate: '/v1/bizPopularDesignTag/update',
      path: '/v1/bizPopularDesignTag/update',
      token,
      body: {
        pkId: createdTagId,
        tagName: `${tagName}-更新`,
        isShow: '1',
        sort: 2,
      },
    });

    await runCase({
      name: '热门标签-删除(单个)',
      uiEntry: '待接入',
      method: 'POST',
      pathTemplate: '/v1/bizPopularDesignTag/deleteById/{pkId}',
      path: `/v1/bizPopularDesignTag/deleteById/${createdTagId}`,
      token,
    });

    await runCase({
      name: '热门标签-删除(批量)',
      uiEntry: '待接入',
      method: 'POST',
      pathTemplate: '/v1/bizPopularDesignTag/deleteByIds',
      path: '/v1/bizPopularDesignTag/deleteByIds',
      token,
      body: {
        ids: [createdTagId],
      },
      expectSuccess: false,
    });
  } else {
    report.notes.push({
      case: '热门标签-新增',
      detail: '新增未返回可用ID，跳过 update/deleteById/deleteByIds。'
    });
  }

  await runCase({
    name: '意见反馈保存',
    uiEntry: 'components/screens/mine/help-feedback-screen.tsx',
    method: 'POST',
    pathTemplate: '/v1/appUserFeedback/save',
    path: '/v1/appUserFeedback/save',
    token,
    body: {
      feedback: `联调反馈-${testTag}`,
    },
  });

  await runCase({
    name: '微信绑定',
    uiEntry: 'components/screens/mine/account-security-screen.tsx',
    method: 'POST',
    pathTemplate: '/bind/wx',
    path: '/bind/wx',
    token,
    body: {
      code: 'test-code',
    },
    expectSuccess: false,
  });

  await runCase({
    name: '微信登录(测试码)',
    uiEntry: 'components/screens/mine/login-code-screen.tsx',
    method: 'POST',
    pathTemplate: '/login/wechat',
    path: '/login/wechat',
    body: {
      code: 'test-code',
    },
    expectSuccess: false,
  });
  report.notes.push({
    case: '微信相关',
    detail: '按当前联调范围，微信相关接口仅做字段对齐，不纳入压测失败统计。',
  });

  await runCase({
    name: '账号注销申请',
    uiEntry: 'components/screens/mine/account-deletion-screen.tsx',
    method: 'GET',
    pathTemplate: '/userOff',
    path: '/userOff',
    token,
  });

  await runCase({
    name: '账号注销撤销',
    uiEntry: 'components/screens/mine/account-deletion-screen.tsx',
    method: 'GET',
    pathTemplate: '/cancel/userOff',
    path: '/cancel/userOff',
    token,
  });

  await runCase({
    name: '健康检查',
    uiEntry: '诊断',
    method: 'GET',
    pathTemplate: '/health',
    path: '/health',
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '安全上传URL',
    uiEntry: 'features/diy-editor/repository.ts',
    method: 'POST',
    pathTemplate: '/secureImageUploadUrl',
    path: '/secureImageUploadUrl',
    token,
    body: {
      objectName: [`debug/${testTag}.png`],
      contentType: ['image/png'],
    },
  });

  await runCase({
    name: '工艺分页',
    uiEntry: 'features/catalog/repository.ts',
    method: 'POST',
    pathTemplate: '/v1/bizPrintEffect/findPageBySearch',
    path: '/v1/bizPrintEffect/findPageBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
      isShow: 1,
    },
  });

  await runCase({
    name: '退出登录',
    uiEntry: 'features/account/repository.ts',
    method: 'GET',
    pathTemplate: '/logOut',
    path: '/logOut',
    token,
  });

  if (token) {
    await httpRequest({
      method: 'POST',
      path: '/v1/appUser/update',
      token,
      body: {
        userName: nicknameRollback,
      },
    }).catch(() => undefined);
  }

  for (const item of report.results) {
    if (NON_UI_BACKEND_CALLBACK_PATHS.has(item.pathTemplate)) {
      continue;
    }

    const requiredFailed = item.requestCheck.missingRequiredFields.length > 0;
    const excludedFromStress = EXCLUDED_STRESS_PATHS.has(item.pathTemplate);
    const unexpectedSuccess = item.expectSuccess && !item.isBusinessSuccess && !excludedFromStress;
    const schemaGap = item.responseCheck.undocumentedDataFields.length > 0;

    if (requiredFailed || unexpectedSuccess || schemaGap) {
      report.issues.push({
        type: requiredFailed ? 'contract' : unexpectedSuccess ? 'backend' : 'schema',
        case: item.name,
        endpoint: `${item.method} ${item.pathTemplate}`,
        detail: {
          code: item.code,
          msg: item.msg,
          missingRequiredFields: item.requestCheck.missingRequiredFields,
          undocumentedDataFields: item.responseCheck.undocumentedDataFields,
        },
      });
    }
  }

  report.finishedAt = new Date().toISOString();
  return report;
}

run()
  .then((report) => {
    const outDir = path.join(ROOT, 'docs', 'plans');
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }

    const outputFile = path.join(outDir, '2026-04-29-api-flow-contract-check.json');
    fs.writeFileSync(outputFile, JSON.stringify(report, null, 2), 'utf8');
    console.log(outputFile);
    console.log(JSON.stringify({
      total: report.results.length,
      issueCount: report.issues.length,
    }, null, 2));
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
