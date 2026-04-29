const fs = require('fs');
const path = require('path');

const PHONE = '13100000001';
const SMS_CODE = '1111';
const ROOT = process.cwd();
const OPENAPI_FILE = path.join(ROOT, '接口文档.openapi.json');
const ENV_FILE = path.join(ROOT, '.env.development');
const SUCCESS_CODE = '10000';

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
    json = { raw: text };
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

function summarizeCase(caseItem, requestCheck, responseCheck, payload) {
  return {
    name: caseItem.name,
    method: caseItem.method,
    pathTemplate: caseItem.pathTemplate,
    path: caseItem.path,
    httpStatus: caseItem.httpStatus,
    code: payload?.code,
    msg: payload?.msg,
    status: payload?.status,
    isBusinessSuccess: isSuccessCode(payload?.code),
    expectSuccess: caseItem.expectSuccess !== false,
    requestBody: caseItem.body,
    requestCheck,
    responseCheck,
    responseDataPreview: pickSampleData(payload?.data),
  };
}

function toArrayData(data) {
  if (Array.isArray(data)) {
    return data;
  }

  if (data && typeof data === 'object') {
    const list = data.list ?? data.records ?? data.rows ?? data.items ?? [];
    if (Array.isArray(list)) {
      return list;
    }
  }

  return [];
}

async function run() {
  const report = {
    startedAt: new Date().toISOString(),
    mode: 'non-biz',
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
  let userId = '';
  let countryId = '';
  let createdAddressId = '';
  let firstOrderId = '';
  let firstDesignId = '';
  const testTag = `app联调${Date.now()}`;
  const rollbackNickname = '测试2';

  async function runCase(input) {
    let result;
    try {
      result = await httpRequestWithRetry(input);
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
    const requestCheck = compareRequest(input.pathTemplate, input.method, input.body);
    const responseCheck = compareResponse(input.pathTemplate, input.method, result.payload);
    const summary = summarizeCase(
      {
        ...input,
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

  await runCase({
    name: '发送短信验证码',
    method: 'POST',
    pathTemplate: '/send/sms',
    path: '/send/sms',
    body: {
      phone: PHONE,
    },
    expectSuccess: false,
  });

  const loginCase = await runCase({
    name: '短信登录',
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
      case: '短信登录',
      detail: '登录未返回 token，无法继续非 biz 接口联调。',
    });
    report.finishedAt = new Date().toISOString();
    return report;
  }

  const userInfoCase = await runCase({
    name: '获取用户信息',
    method: 'GET',
    pathTemplate: '/getUserInfo',
    path: '/getUserInfo',
    token,
  });

  const userInfo = userInfoCase.payload?.data || {};
  userId = userInfo?.pkId ? String(userInfo.pkId) : '';
  countryId = userInfo?.countryId ? String(userInfo.countryId) : '';

  await runCase({
    name: '检查版本(iOS)',
    method: 'GET',
    pathTemplate: '/v1/app/version/{platform}',
    path: '/v1/app/version/2',
    token,
  });

  await runCase({
    name: '检查版本(Android)',
    method: 'GET',
    pathTemplate: '/v1/app/version/{platform}',
    path: '/v1/app/version/1',
    token,
  });

  await runCase({
    name: '更新用户昵称',
    method: 'POST',
    pathTemplate: '/v1/appUser/update',
    path: '/v1/appUser/update',
    token,
    body: {
      userName: `${rollbackNickname}_${testTag}`,
    },
  });

  await runCase({
    name: '绑定手机号',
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

  await runCase({
    name: '微信绑定',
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
    method: 'POST',
    pathTemplate: '/login/wechat',
    path: '/login/wechat',
    body: {
      code: 'test-code',
    },
    expectSuccess: false,
  });

  await runCase({
    name: '地址列表(全量)',
    method: 'POST',
    pathTemplate: '/v1/appUserAddress/findAllBySearch',
    path: '/v1/appUserAddress/findAllBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 100,
      userId,
    },
  });

  const addressPageCase = await runCase({
    name: '地址列表(分页)',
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

  const saveAddressCase = await runCase({
    name: '新增地址',
    method: 'POST',
    pathTemplate: '/v1/appUserAddress/save',
    path: '/v1/appUserAddress/save',
    token,
    body: {
      addressType: 'home',
      country: countryId || undefined,
      userId: userId || undefined,
      province: '北京市',
      city: '北京市',
      district: '朝阳区',
      detailAddress: `${testTag}朝阳路88号`,
      recipient: '联调测试',
      recipientPhone: PHONE,
      isDefault: 0,
    },
  });

  if (saveAddressCase.summary.isBusinessSuccess) {
    const addressRows = toArrayData(addressPageCase.payload?.data);
    const hit = addressRows.find((item) => String(item?.detailAddress || '').includes(testTag));
    createdAddressId = hit?.pkId ? String(hit.pkId) : '';
  }

  if (createdAddressId) {
    await runCase({
      name: '地址详情',
      method: 'GET',
      pathTemplate: '/v1/appUserAddress/findById/{pkId}',
      path: `/v1/appUserAddress/findById/${createdAddressId}`,
      token,
    });

    await runCase({
      name: '更新地址',
      method: 'POST',
      pathTemplate: '/v1/appUserAddress/update',
      path: '/v1/appUserAddress/update',
      token,
      body: {
        pkId: createdAddressId,
        addressType: 'home',
        country: countryId || undefined,
        userId: userId || undefined,
        province: '北京市',
        city: '北京市',
        district: '朝阳区',
        detailAddress: `${testTag}朝阳路99号`,
        recipient: '联调更新',
        recipientPhone: PHONE,
        isDefault: 0,
      },
    });

    await runCase({
      name: '删除地址',
      method: 'POST',
      pathTemplate: '/v1/appUserAddress/deleteById/{pkId}',
      path: `/v1/appUserAddress/deleteById/${createdAddressId}`,
      token,
    });
  } else {
    report.notes.push({
      case: '新增地址',
      detail: '新增地址后未在分页列表命中本次记录，改为使用样例ID=1执行地址详情/更新/删除覆盖。',
    });

    await runCase({
      name: '地址详情(样例ID)',
      method: 'GET',
      pathTemplate: '/v1/appUserAddress/findById/{pkId}',
      path: '/v1/appUserAddress/findById/1',
      token,
      expectSuccess: false,
    });

    await runCase({
      name: '更新地址(样例ID)',
      method: 'POST',
      pathTemplate: '/v1/appUserAddress/update',
      path: '/v1/appUserAddress/update',
      token,
      body: {
        pkId: '1',
        addressType: 'home',
        country: countryId || undefined,
        userId: userId || undefined,
        province: '北京市',
        city: '北京市',
        district: '朝阳区',
        detailAddress: `${testTag}样例地址`,
        recipient: '联调样例',
        recipientPhone: PHONE,
        isDefault: 0,
      },
      expectSuccess: false,
    });

    await runCase({
      name: '删除地址(样例ID)',
      method: 'POST',
      pathTemplate: '/v1/appUserAddress/deleteById/{pkId}',
      path: '/v1/appUserAddress/deleteById/1',
      token,
      expectSuccess: false,
    });
  }

  await runCase({
    name: '缺少机型登记',
    method: 'POST',
    pathTemplate: '/v1/appUserPhoneModel/save',
    path: '/v1/appUserPhoneModel/save',
    token,
    body: {
      isNotice: 1,
      phoneBrand: '联调品牌',
      phoneModel: `联调机型-${testTag}`,
    },
  });

  await runCase({
    name: '抠图记录列表',
    method: 'POST',
    pathTemplate: '/v1/appUserCutoutImg/findAllBySearch',
    path: '/v1/appUserCutoutImg/findAllBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
      userId: userId || undefined,
    },
  });

  await runCase({
    name: '抠图记录保存(直传URL)',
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
    method: 'POST',
    pathTemplate: '/v1/appUserCutoutImg/saveByFile',
    path: '/v1/appUserCutoutImg/saveByFile',
    token,
    rawBody: formData,
    expectSuccess: false,
  });

  const orderPageCase = await runCase({
    name: '订单列表',
    method: 'POST',
    pathTemplate: '/v1/ordOrder/findPageBySearch',
    path: '/v1/ordOrder/findPageBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 30,
      userId: userId || undefined,
    },
  });

  const firstOrder = toArrayData(orderPageCase.payload?.data)[0] || null;
  firstOrderId = firstOrder?.pkId ? String(firstOrder.pkId) : '1';

  await runCase({
    name: '订单保存(最小请求)',
    method: 'POST',
    pathTemplate: '/v1/ordOrder/save',
    path: '/v1/ordOrder/save',
    token,
    body: {
      userId: userId || undefined,
      phoneCaseId: 1,
      printEffectId: 1,
      brandId: 1,
      modelId: 1,
      orderStatus: 1,
    },
    expectSuccess: false,
  });

  await runCase({
    name: '订单详情',
    method: 'GET',
    pathTemplate: '/v1/ordOrder/findById/{pkId}',
    path: `/v1/ordOrder/findById/${firstOrderId}`,
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '订单取消',
    method: 'POST',
    pathTemplate: '/v1/ordOrder/cancel/{pkId}',
    path: `/v1/ordOrder/cancel/${firstOrderId}`,
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '订单支付',
    method: 'POST',
    pathTemplate: '/v1/ordOrder/pay/{id}',
    path: `/v1/ordOrder/pay/${firstOrderId}`,
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '订单确认收货',
    method: 'POST',
    pathTemplate: '/v1/ordOrder/confirmReceipt/{pkId}',
    path: `/v1/ordOrder/confirmReceipt/${firstOrderId}`,
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '订单删除',
    method: 'POST',
    pathTemplate: '/v1/ordOrder/deleteById/{pkId}',
    path: `/v1/ordOrder/deleteById/${firstOrderId}`,
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '订单支付回调',
    method: 'POST',
    pathTemplate: '/v1/ordOrder/payNotify',
    path: '/v1/ordOrder/payNotify',
    token,
    body: {
      id: firstOrderId,
      tradeNo: `debug-${testTag}`,
      payAmount: 0.01,
      payStatus: 'SUCCESS',
    },
    expectSuccess: false,
  });

  await runCase({
    name: '订单评价列表',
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
    method: 'GET',
    pathTemplate: '/v1/ordOrderReview/findById/{pkId}',
    path: '/v1/ordOrderReview/findById/1',
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '订单评价保存(最小请求)',
    method: 'POST',
    pathTemplate: '/v1/ordOrderReview/save',
    path: '/v1/ordOrderReview/save',
    token,
    body: {},
    expectSuccess: false,
  });

  await runCase({
    name: '退款申请保存(最小请求)',
    method: 'POST',
    pathTemplate: '/v1/appUserRefundApply/save',
    path: '/v1/appUserRefundApply/save',
    token,
    body: {},
    expectSuccess: false,
  });

  await runCase({
    name: '系统配置',
    method: 'GET',
    pathTemplate: '/v1/setGeneralSetting/find',
    path: '/v1/setGeneralSetting/find',
    token,
  });

  const designPageCase = await runCase({
    name: '我的设计分页',
    method: 'POST',
    pathTemplate: '/v1/appUserDesign/findPageBySearch',
    path: '/v1/appUserDesign/findPageBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
      userId: userId || undefined,
    },
  });

  await runCase({
    name: '我的设计全量',
    method: 'POST',
    pathTemplate: '/v1/appUserDesign/findAllBySearch',
    path: '/v1/appUserDesign/findAllBySearch',
    token,
    body: {
      pageNum: 1,
      pageSize: 20,
      userId: userId || undefined,
    },
  });

  const firstDesign = toArrayData(designPageCase.payload?.data)[0] || null;
  firstDesignId = firstDesign?.pkId ? String(firstDesign.pkId) : '1';

  await runCase({
    name: '我的设计详情',
    method: 'GET',
    pathTemplate: '/v1/appUserDesign/findById/{pkId}',
    path: `/v1/appUserDesign/findById/${firstDesignId}`,
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '我的设计删除(样例ID)',
    method: 'POST',
    pathTemplate: '/v1/appUserDesign/deleteById/{pkId}',
    path: `/v1/appUserDesign/deleteById/${firstDesignId}`,
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '意见反馈保存',
    method: 'POST',
    pathTemplate: '/v1/appUserFeedback/save',
    path: '/v1/appUserFeedback/save',
    token,
    body: {
      feedback: `联调反馈-${testTag}`,
      contact: PHONE,
    },
  });

  await runCase({
    name: '安全上传URL',
    method: 'POST',
    pathTemplate: '/secureImageUploadUrl',
    path: '/secureImageUploadUrl',
    token,
    body: {
      objectName: [`debug/${testTag}.png`],
      contentType: ['image/png'],
    },
  });

  report.notes.push({
    case: '优惠券分页',
    detail: '按当前联调范围（优惠券暂不开发）本轮未执行 /v1/ordCoupon/findPageBySearch。',
  });

  await runCase({
    name: '账号注销申请',
    method: 'GET',
    pathTemplate: '/userOff',
    path: '/userOff',
    token,
  });

  await runCase({
    name: '账号注销撤销',
    method: 'GET',
    pathTemplate: '/cancel/userOff',
    path: '/cancel/userOff',
    token,
  });

  await runCase({
    name: '健康检查',
    method: 'GET',
    pathTemplate: '/health',
    path: '/health',
    token,
    expectSuccess: false,
  });

  await runCase({
    name: '退出登录',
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
        userName: rollbackNickname,
      },
    }).catch(() => undefined);
  }

  for (const item of report.results) {
    const requiredFailed = item.requestCheck.missingRequiredFields.length > 0;
    const unexpectedSuccess = item.expectSuccess && !item.isBusinessSuccess;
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

    const outputFile = path.join(outDir, '2026-04-29-api-flow-contract-check-non-biz.json');
    fs.writeFileSync(outputFile, JSON.stringify(report, null, 2), 'utf8');
    console.log(outputFile);
    console.log(
      JSON.stringify(
        {
          total: report.results.length,
          issueCount: report.issues.length,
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
