const fs = require('fs');
const path = require('path');

const PHONE = process.env.API_TEST_PHONE || '13100000001';
const SMS_CODE = process.env.API_TEST_SMS_CODE || '1111';
const ROOT = process.cwd();
const ENV_FILE = path.join(ROOT, '.env.development');
const OUT_DIR = path.join(ROOT, 'docs', 'plans');
const SUCCESS_CODE = '10000';
const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_ROUNDS = Number(process.env.API_PRESSURE_ROUNDS || 3);
const DEFAULT_CONCURRENCY = Number(process.env.API_PRESSURE_CONCURRENCY || 4);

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
  const normalized = normalizeCode(code);
  return normalized === SUCCESS_CODE || normalized === 'RAW';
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

function percentile(values, ratio) {
  if (!values.length) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1);
  return sorted[index];
}

function summarizeEndpoint(endpoint, samples) {
  const durations = samples.map((item) => item.ms);
  const okSamples = samples.filter((item) => item.ok);
  const codes = samples.reduce((acc, item) => {
    const code = normalizeCode(item.code);
    acc[code] = (acc[code] || 0) + 1;
    return acc;
  }, {});

  return {
    name: endpoint.name,
    method: endpoint.method,
    path: endpoint.path,
    total: samples.length,
    success: okSamples.length,
    successRate: samples.length ? Number((okSamples.length / samples.length).toFixed(4)) : 0,
    minMs: Number(Math.min(...durations).toFixed(1)),
    avgMs: Number((durations.reduce((sum, item) => sum + item, 0) / durations.length).toFixed(1)),
    p50Ms: Number(percentile(durations, 0.5).toFixed(1)),
    p95Ms: Number(percentile(durations, 0.95).toFixed(1)),
    maxMs: Number(Math.max(...durations).toFixed(1)),
    codes,
    lastMessage: samples.findLast((item) => item.msg)?.msg || '',
    lastCount: samples.findLast((item) => typeof item.count === 'number')?.count ?? 0,
  };
}

async function httpRequest(endpoint, token) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const started = performance.now();

  try {
    const headers = {
      Accept: 'application/json',
      ...(endpoint.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: token } : {}),
    };

    const response = await fetch(`${BASE_URL}${endpoint.path}`, {
      method: endpoint.method,
      headers,
      body: endpoint.body === undefined ? undefined : JSON.stringify(endpoint.body),
      signal: controller.signal,
    });
    const text = await response.text();
    let payload = null;

    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = { raw: text };
    }

    const code = payload && typeof payload === 'object' && 'code' in payload ? payload.code : 'RAW';
    const count = extractArray(payload?.data).length;

    return {
      httpStatus: response.status,
      ms: performance.now() - started,
      code,
      msg: payload?.msg || '',
      count,
      ok: response.ok && isSuccessCode(code),
    };
  } catch (error) {
    return {
      httpStatus: 0,
      ms: performance.now() - started,
      code: error?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR',
      msg: error?.message || String(error),
      count: 0,
      ok: false,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function login() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const started = performance.now();
  const response = await fetch(`${BASE_URL}/login/sms`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      phone: PHONE,
      smsCode: SMS_CODE,
    }),
    signal: controller.signal,
  });

  try {
    const payload = await response.json();
    const token = payload?.data?.token || '';

    return {
      httpStatus: response.status,
      ms: performance.now() - started,
      code: payload?.code,
      msg: payload?.msg,
      token,
    };
  } finally {
    clearTimeout(timer);
  }
}

function createEndpoints(brandId) {
  return [
    { name: 'health', method: 'GET', path: '/health', noAuth: true },
    { name: '获取用户信息', method: 'GET', path: '/getUserInfo' },
    { name: '查询品牌', method: 'POST', path: '/v1/bizBrand/findAllBySearch', body: { pageNum: 1, pageSize: 100 } },
    ...(brandId
      ? [
          {
            name: '按品牌查询型号',
            method: 'POST',
            path: '/v1/bizModel/findAllBySearch',
            body: { pageNum: 1, pageSize: 300, brandId: Number(brandId) },
          },
        ]
      : []),
    {
      name: '查询手机壳材质',
      method: 'POST',
      path: '/v1/bizPhoneCase/findAllBySearch',
      body: { pageNum: 1, pageSize: 100, isShow: 1 },
    },
    {
      name: '查询设计工艺',
      method: 'POST',
      path: '/v1/bizPrintEffect/findAllBySearch',
      body: { pageNum: 1, pageSize: 100, isShow: 1 },
    },
    {
      name: '查询图片分类',
      method: 'POST',
      path: '/v1/bizPictureType/findAllBySearch',
      body: { pageNum: 1, pageSize: 100 },
    },
    {
      name: '查询贴纸分类',
      method: 'POST',
      path: '/v1/bizStickerType/findAllBySearch',
      body: { pageNum: 1, pageSize: 100 },
    },
    {
      name: '分页查询订单',
      method: 'POST',
      path: '/v1/ordOrder/findPageBySearch',
      body: { pageNum: 1, pageSize: 20 },
    },
    {
      name: '查询收货地址',
      method: 'POST',
      path: '/v1/appUserAddress/findAllBySearch',
      body: { pageNum: 1, pageSize: 50 },
    },
    {
      name: '分页查询我的设计',
      method: 'POST',
      path: '/v1/appUserDesign/findPageBySearch',
      body: { pageNum: 1, pageSize: 20 },
    },
    {
      name: '查询热门标签',
      method: 'POST',
      path: '/v1/bizPopularDesignTag/findAllBySearch',
      body: { pageNum: 1, pageSize: 50 },
    },
    { name: '查询基础设置', method: 'GET', path: '/v1/setGeneralSetting/find' },
  ];
}

async function runPool(items, worker) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(DEFAULT_CONCURRENCY, queue.length) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      await worker(item);
    }
  });

  await Promise.all(workers);
}

async function main() {
  const startedAt = new Date().toISOString();
  const loginResult = await login();

  if (!loginResult.token) {
    throw new Error(`登录失败：code=${loginResult.code}, msg=${loginResult.msg}`);
  }

  const brandResponse = await fetch(`${BASE_URL}/v1/bizBrand/findAllBySearch`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: loginResult.token,
    },
    body: JSON.stringify({ pageNum: 1, pageSize: 100 }),
  }).then((response) => response.json());
  const firstBrand = extractArray(brandResponse?.data)[0];
  const firstBrandId = firstBrand?.pkId || firstBrand?.brandId || firstBrand?.id || '';
  const endpoints = createEndpoints(firstBrandId);
  const samplesByEndpoint = new Map(endpoints.map((endpoint) => [endpoint.name, []]));
  const jobs = [];

  for (let round = 1; round <= DEFAULT_ROUNDS; round += 1) {
    for (const endpoint of endpoints) {
      jobs.push({ round, endpoint });
    }
  }

  await runPool(jobs, async ({ round, endpoint }) => {
    const result = await httpRequest(endpoint, endpoint.noAuth ? '' : loginResult.token);
    samplesByEndpoint.get(endpoint.name).push({
      round,
      ...result,
    });
  });

  const endpointsReport = endpoints.map((endpoint) =>
    summarizeEndpoint(endpoint, samplesByEndpoint.get(endpoint.name) || [])
  );
  const allSamples = [...samplesByEndpoint.values()].flat();
  const report = {
    startedAt,
    finishedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    mode: 'readonly-pressure',
    account: {
      phone: PHONE,
    },
    options: {
      rounds: DEFAULT_ROUNDS,
      concurrency: DEFAULT_CONCURRENCY,
      timeoutMs: TIMEOUT_MS,
    },
    login: {
      httpStatus: loginResult.httpStatus,
      code: loginResult.code,
      msg: loginResult.msg,
      ms: Number(loginResult.ms.toFixed(1)),
    },
    firstBrandId,
    endpoints: endpointsReport,
    totals: {
      requests: allSamples.length,
      success: allSamples.filter((item) => item.ok).length,
      failed: allSamples.filter((item) => !item.ok).length,
    },
  };

  report.totals.successRate = Number((report.totals.success / report.totals.requests).toFixed(4));

  if (!fs.existsSync(OUT_DIR)) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
  }

  const outputFile = path.join(OUT_DIR, '2026-05-03-api-readonly-pressure-check.json');
  fs.writeFileSync(outputFile, JSON.stringify(report, null, 2), 'utf8');

  console.log(outputFile);
  console.log(
    JSON.stringify(
      {
        requests: report.totals.requests,
        success: report.totals.success,
        failed: report.totals.failed,
        successRate: report.totals.successRate,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
