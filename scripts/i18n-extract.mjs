#!/usr/bin/env node
/**
 * 多语言文案提取脚本（只读扫描，不修改任何源码）。
 *
 * 用途：扫描 app / components / features / hooks / utils / constants / api 下的 .ts|.tsx，
 * 借助 TypeScript 编译器 API 区分「注释 / JSX 文本 / 字符串字面量 / 模板字面量」，
 * 把真正会渲染到界面上的中文提取为 i18n 资源，其余中文单列为审计台账，
 * 供后续用 AI 逐条替换。
 *
 * 产物：
 *   i18n/locales/zh-CN.json       待替换的 i18next 中文资源（按命名空间嵌套）
 *   docs/i18n/中文提取清单.md      人 / AI 可读的提取台账与统计
 *   docs/i18n/中文提取清单.csv     表格版台账，便于筛选与批处理
 *
 * 用法：
 *   npm run i18n:extract
 *   node scripts/i18n-extract.mjs --out-dir <目录> --attrs 额外属性1,额外属性2
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

// ---------------------------------------------------------------------------
// 配置区
// ---------------------------------------------------------------------------

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(SCRIPT_DIR, '..');

/** 扫描根目录：只处理业务源码，原生工程 / 资产 / 文档 / 技能脚本不在本轮范围。 */
const SCAN_ROOTS = ['app', 'components', 'features', 'hooks', 'utils', 'constants', 'api'];

/** 遍历时直接跳过的目录名。 */
const EXCLUDED_DIRS = new Set([
  'node_modules',
  '.git',
  '.expo',
  'ios',
  'android',
  'dist',
  'build',
  'tmp',
  'docs',
  'helloagents',
  'assets',
  '.codex',
  'py-scripts',
  'plugins',
  'patches',
  'modules',
]);

/**
 * 生成型数据文件：内容由脚本从外部数据源生成（行政区划、机型别名快照等），
 * 天然带大量中文但都不是界面文案；生成器已把它们与业务源码隔离，放进台账只会淹没真正要翻译的条目。
 * 只按后缀 / 文件名匹配生成产物；同目录手写的 normalize-device-model.ts 仍需正常扫描。
 */
const EXCLUDED_FILE_SUFFIXES = ['.generated.ts', '.generated.tsx'];

const EXCLUDED_FILE_PATTERNS = [/china-region-data[.]ts$/];

/**
 * 视为「代码关键字」而非界面文案的匹配方法：.includes("双层")、indexOf("省") 这类调用里，
 * 中文字面量参与的是分支判断；若被当成文案翻译，判断条件会随语言切换而失效。
 */
const MATCH_CALLEE_METHODS = new Set(['includes', 'indexOf', 'lastIndexOf', 'startsWith', 'endsWith', 'match', 'search', 'test']);

/** 比较运算符里参与判断的中文字面量（=== / !== / > / < 等）。 */
const COMPARISON_OPERATORS = new Set([
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
]);

/** 该文件是否为生成型数据文件（不参与文案提取）。 */
function isGeneratedDataFile(relativePath) {
  if (EXCLUDED_FILE_SUFFIXES.some((suffix) => relativePath.endsWith(suffix))) return true;
  return EXCLUDED_FILE_PATTERNS.some((pattern) => pattern.test(relativePath));
}
/**
 * 文案字段的语义后缀。JSX 属性名与对象字面量键名命中该后缀即视为「需翻译」，
 * 例如 confirmLabel / loadingLabel / rightText / selectedDescription。
 */
const TEXT_KEY_PATTERN =
  /(?:label|title|subtitle|text|message|placeholder|hint|tip|note|description|desc|content|tooltip|intro|header)$/i;

/**
 * 额外按整名匹配的 JSX 属性（不适用于对象字面量键名）。
 * value 的语义不稳定（可能是状态值而不是界面文案），默认不纳入，
 * 需要时用 --attrs value 显式开启。
 */
const JSX_ATTR_EXACT = new Set(['accessibilitylabel']);

/** 视为日志调用的被调用者名称，其字符串实参不计入翻译。 */
/**
 * 视为日志调用的被调用者名称，其字符串实参不计入翻译。
 * debugLog / case3dTrace 是本仓库自有的日志与追踪工具（api/debug-log.ts、api/case3d-trace.ts），
 * 它们的 scope / label 会拼进 console 输出，是诊断信息而不是界面文案。
 */
const LOG_CALLEES = new Set([
  'console',
  'devLog',
  'devlog',
  'debugLog',
  'debuglog',
  'case3dTrace',
  'case3dtrace',
  // traceDiyExportStage(stage, mode, operation) 的 stage 是诊断标签，会写进 case3dTrace 输出。
  'tracediyexportstage',
]);

/** 判断中文的正则。 */
const CJK_PATTERN = /[\u4e00-\u9fff]/;

/** 跨文件出现次数达到该阈值时，文案归并到 common.* 命名空间。 */
const COMMON_MIN_FILES = 2;

/** Markdown 清单中「待确认明细」最多展开的行数，完整明细以 CSV 为准。 */
const REVIEW_DETAIL_LIMIT = 200;

const KIND_LABELS = {
  translate: '需翻译',
  review: '待确认',
};

// ---------------------------------------------------------------------------
// 命令行参数
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const options = { outDir: null, extraAttrs: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out-dir') options.outDir = argv[++i];
    else if (arg === '--attrs') options.extraAttrs.push(...String(argv[++i] || '').split(','));
    else if (arg === '--help' || arg === '-h') {
      console.log('用法: node scripts/i18n-extract.mjs [--out-dir <目录>] [--attrs a,b,c]');
      process.exit(0);
    } else {
      throw new Error('未知参数: ' + arg);
    }
  }
  return options;
}

// ---------------------------------------------------------------------------
// 文件遍历
// ---------------------------------------------------------------------------

function collectFiles(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(full, out);
    else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')) out.push(full);
  }
}

/**
 * 统计含中文的注释数量（注释不属于翻译范围，只做计数以便对照）。
 * 用 AST 的 leading / trailing 注释区间统计，而不是自己扫 token：
 * ts.createScanner 遇到模板字面量会停留在头部 token 并丢失剩余输入，
 * 导致模板字符串之后的注释被静默漏算（实测全仓少计约 28%），同时这也免去第二次扫描。
 */
function countCommentCJK(sourceFile, source) {
  const seen = new Set();
  let count = 0;
  const collect = (ranges) => {
    for (const range of ranges || []) {
      if (seen.has(range.pos)) continue;
      seen.add(range.pos);
      if (CJK_PATTERN.test(source.slice(range.pos, range.end))) count += 1;
    }
  };
  const visit = (node) => {
    collect(ts.getLeadingCommentRanges(source, node.getFullStart()));
    collect(ts.getTrailingCommentRanges(source, node.getEnd()));
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return count;
}

// ---------------------------------------------------------------------------
// 命名工具
// ---------------------------------------------------------------------------

/** 短横线 / 下划线 / 驼峰 / 全大写标识符统一转小驼峰，用于拼接可读 key。 */
function camelize(value) {
  const words = String(value)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  if (!words.length) return 'text';
  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      return index === 0 ? lower : lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join('');
}

/**
 * 由相对路径推导命名空间：保留扫描根目录在内的全部目录段，小驼峰后以点连接。
 * 保留顶层根目录是为了避免不同根目录下的同名子目录（components/order 与
 * features/order）落到同一命名空间而互相覆盖 key。
 */
function namespaceFor(relativePath) {
  const segments = relativePath.split('/').slice(0, -1);
  return segments.map(camelize).join('.');
}

function findAncestor(node, predicate) {
  let current = node.parent;
  while (current) {
    if (predicate(current)) return current;
    current = current.parent;
  }
  return null;
}

function nameOfDeclaration(node) {
  if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isClassDeclaration(node)) {
    return node.name ? node.name.text : null;
  }
  if (ts.isMethodDeclaration(node) && node.name && ts.isIdentifier(node.name)) return node.name.text;
  return null;
}

/** 取最近一层「函数 / 组件 / 变量」的名字，作为 key 的语义来源。 */
function enclosingBaseName(node) {
  const fn = findAncestor(node, (current) => ts.isFunctionLike(current) || ts.isClassDeclaration(current));
  if (fn) {
    const own = nameOfDeclaration(fn);
    if (own) return own;
    const parent = fn.parent;
    if (parent && ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) return parent.name.text;
    if (parent && ts.isPropertyAssignment(parent) && ts.isIdentifier(parent.name)) return parent.name.text;
  }
  const variable = findAncestor(node, ts.isVariableDeclaration);
  if (variable && ts.isIdentifier(variable.name)) return variable.name.text;
  return null;
}

function tagNameOfJsx(node) {
  if (ts.isJsxElement(node)) return node.openingElement.tagName.getText();
  if (ts.isJsxSelfClosingElement(node)) return node.tagName.getText();
  return null;
}

/**
 * 条件渲染与逻辑兜底运算符：这些包装不改变字面量的渲染语义，可以安全穿透。
 * 比较运算（=== / !==）与算术运算（+）不在此列，避免把判断用的字面量当成文案。
 */
const DISPLAY_BINARY_OPERATORS = new Set([
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
]);

function isDisplayWrapper(node) {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isConditionalExpression(node)
  ) {
    return true;
  }
  return ts.isBinaryExpression(node) && DISPLAY_BINARY_OPERATORS.has(node.operatorToken.kind);
}

/**
 * 向上穿过条件 / 逻辑 / 括号包装，找到真正承载该字面量的 JSX 表达式容器。
 * 用于识别 {cond ? '加载失败' : '加载完成'} 这类条件渲染文案。
 */
function jsxExpressionContainerOf(node) {
  let current = node;
  while (current.parent && isDisplayWrapper(current.parent)) current = current.parent;
  const parent = current.parent;
  return parent && ts.isJsxExpression(parent) ? parent : null;
}

/** JSX 属性名，兼容属性值被 {} / 条件 / 括号包裹的写法。 */
function jsxAttributeOf(node) {
  const container = jsxExpressionContainerOf(node);
  if (container && container.parent && ts.isJsxAttribute(container.parent)) {
    return container.parent.name.getText();
  }
  const parent = node.parent;
  if (parent && ts.isJsxAttribute(parent)) return parent.name.getText();
  return null;
}

function isJsxChildExpression(node) {
  const container = jsxExpressionContainerOf(node);
  if (!container) return false;
  const grand = container.parent;
  return Boolean(grand && (ts.isJsxElement(grand) || ts.isJsxFragment(grand)));
}

/**
 * 已知「实参即界面文案」的调用：键为小写调用名，值为承载文案的实参下标。
 * 这些文案确实会显示给用户，但 AST 里只是普通函数实参，需显式登记才能进「需翻译」。
 */
const UI_MESSAGE_CALLEES = new Map([
  ['alert.alert', new Set([0, 1])],
  ['showtoast', new Set([0])],
  ['showglobaltoast', new Set([0])],
]);

function calleeDisplayName(call) {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.getText();
  return null;
}

/** 该字面量是否作为已知 UI 提示调用的文案实参（允许穿过条件 / 逻辑 / 括号包装）。 */
function isUiMessageArgument(node) {
  let current = node;
  while (current.parent && isDisplayWrapper(current.parent)) current = current.parent;
  const parent = current.parent;
  if (!parent || !ts.isCallExpression(parent)) return false;
  const name = calleeDisplayName(parent);
  if (!name) return false;
  const allowed = UI_MESSAGE_CALLEES.get(name.toLowerCase());
  if (!allowed) return false;
  const index = parent.arguments.indexOf(current);
  return index >= 0 && allowed.has(index);
}

function isLoggingArgument(node) {
  const call = findAncestor(node, ts.isCallExpression);
  if (!call) return false;
  const callee = call.expression;
  let name = null;
  if (ts.isIdentifier(callee)) name = callee.text;
  else if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression)) {
    name = callee.expression.text;
  }
  return Boolean(name && LOG_CALLEES.has(name));
}

/** 开发期 mock / 诊断函数的函数名模式：这些函数里的中文是测试数据或日志，与界面文案无关。 */
const MOCK_FUNCTION_PATTERN = /mock|fixture/i;
const DIAGNOSTIC_FUNCTION_PATTERN = /^(?:log|trace|debug|report)[A-Z0-9]/;

/** 取最近一层具名函数的函数名（函数声明 / 方法 / 变量化箭头函数 / 对象方法）。 */
function enclosingFunctionName(node) {
  let current = node.parent;
  while (current) {
    if (ts.isFunctionDeclaration(current) || ts.isMethodDeclaration(current) || ts.isFunctionExpression(current)) {
      return current.name ? current.name.getText() : '';
    }
    if (ts.isArrowFunction(current)) {
      const parent = current.parent;
      if (parent && ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) return parent.name.text;
      if (parent && ts.isPropertyAssignment(parent) && ts.isIdentifier(parent.name)) return parent.name.text;
      return '';
    }
    current = current.parent;
  }
  return '';
}

/**
 * 该字面量是否属于「非文案上下文」：
 *   buildDevelopmentMockRemoteOrders() → 开发期假订单数据（Platform.OS === "web" 才启用）
 *   logQualityProfile()                → 3D 画质诊断日志
 * 这些中文只为本地联调 / 诊断存在，不进翻译台账，避免污染真正的界面文案。
 */
function isNonCopyLiteral(node) {
  const name = enclosingFunctionName(node);
  return MOCK_FUNCTION_PATTERN.test(name) || DIAGNOSTIC_FUNCTION_PATTERN.test(name);
}

function isModuleSpecifier(node) {
  const parent = node.parent;
  if (!parent) return false;
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) return true;
  if (ts.isCallExpression(parent) && parent.expression.kind === ts.SyntaxKind.ImportKeyword) return true;
  return false;
}

/** 通过 --attrs 追加的文案属性（统一小写）。 */
const EXTRA_TEXT_KEYS = new Set();

/** JSX 属性名是否承载界面文案。 */
function isTextJsxAttribute(name) {
  const lower = name.toLowerCase();
  return TEXT_KEY_PATTERN.test(lower) || JSX_ATTR_EXACT.has(lower) || EXTRA_TEXT_KEYS.has(lower);
}

/** 对象字面量键名是否承载界面文案。 */
function isTextObjectKey(name) {
  const lower = name.toLowerCase();
  return TEXT_KEY_PATTERN.test(lower) || EXTRA_TEXT_KEYS.has(lower);
}

// ---------------------------------------------------------------------------
// 节点分类与取值
// ---------------------------------------------------------------------------

/** JavaScript 字面量关键字：转成 {{占位符}} 会生成无效的 i18next 变量名。 */
const RESERVED_PLACEHOLDER_NAMES = new Set(['null', 'true', 'false', 'undefined', 'this', 'NaN', 'Infinity']);

/** 表达式能否安全转成 i18next 占位符：简单标识符 / 属性访问，且不是 JS 字面量关键字。 */
function isUsablePlaceholderName(expression) {
  return (
    /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(expression) &&
    !RESERVED_PLACEHOLDER_NAMES.has(expression)
  );
}

/** 把模板字面量转成 i18next 占位符；变量名不可安全推断时返回 ok=false。 */
function convertTemplate(node) {
  let text = node.head.text;
  let ok = true;
  const expressions = [];
  for (const span of node.templateSpans) {
    const expression = span.expression.getText();
    const usable = isUsablePlaceholderName(expression);
    if (!usable) ok = false;
    text += usable ? '{{' + expression + '}}' : '{{}}';
    text += span.literal.text;
    expressions.push(expression);
  }
  return { text: text.replace(/\s+/g, ' ').trim(), ok, expressions };
}

/**
 * 按 JSX 真实渲染语义还原一段 JsxText：
 * 丢弃「整行只有空白」的行，去掉非首末行的行首 / 行尾空白，剩余行以一个空格连接，
 * 同时保留与表达式同行的前导 / 尾随空格（如 <Text>你好 {name}</Text> 里的空格）。
 * 不能直接用 node.getText()：它会丢掉与表达式相邻的前导空格，
 * 又会把手写换行 + 缩进误折成一个空格，导致 key 文本多空格 / 少空格，替换后界面出现空格错位。
 */
function readJsxText(node, sourceFile) {
  const lines = node.getFullText(sourceFile).split(/\r\n|\n|\r/);
  let lastNonEmptyLine = 0;
  for (let index = 0; index < lines.length; index += 1) {
    if (/[^ \t]/.test(lines[index])) lastNonEmptyLine = index;
  }
  let text = '';
  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index].replace(/\t/g, ' ');
    if (index !== 0) line = line.replace(/^ +/, '');
    if (index !== lines.length - 1) line = line.replace(/ +$/, '');
    if (line) text += line + (index === lastNonEmptyLine ? '' : ' ');
  }
  return text;
}

/** 该子树内是否含 JSX 元素 / 片段（用于判断表达式能否安全转成占位符）。 */
function containsJsxElement(root) {
  let found = false;
  const walk = (node) => {
    if (found) return;
    if (ts.isJsxElement(node) || ts.isJsxFragment(node) || ts.isJsxSelfClosingElement(node)) {
      found = true;
      return;
    }
    ts.forEachChild(node, walk);
  };
  walk(root);
  return found;
}

/**
 * 把 JSX 元素 / 片段的子节点聚合成一整句文案，表达式转成 i18next 占位符。
 * 只有当全部子节点都是「文本或表达式」时才聚合，遇到嵌套元素返回 null 交给逐节点处理。
 */
function describeJsxContainer(node) {
  const sourceFile = node.getSourceFile();
  const children = node.children;
  if (!children.some((child) => ts.isJsxExpression(child) && child.expression)) return null;
  if (!children.some((child) => ts.isJsxText(child) && CJK_PATTERN.test(child.getText()))) return null;
  if (children.some((child) => ts.isJsxElement(child) || ts.isJsxFragment(child))) return null;
  // 表达式里再嵌 JSX 元素时（如 {cond ? <Text>中文</Text> : null}）也不聚合：
  // 聚合会把整段表达式转成占位符并跳过其子节点，反而丢掉里面的中文。
  if (children.some((child) => ts.isJsxExpression(child) && child.expression && containsJsxElement(child.expression))) {
    return null;
  }

  let text = '';
  let ok = true;
  const expressions = [];
  for (const child of children) {
    if (ts.isJsxText(child)) {
      text += readJsxText(child, sourceFile);
      continue;
    }
    if (!ts.isJsxExpression(child) || !child.expression) continue;
    const expression = child.expression;
    if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) {
      text += expression.text;
      continue;
    }
    const source = expression.getText();
    const usable = isUsablePlaceholderName(source);
    if (!usable) ok = false;
    text += usable ? '{{' + source + '}}' : '{{}}';
    expressions.push(source);
  }

  const normalized = text.trim();
  if (!CJK_PATTERN.test(normalized)) return null;
  const cjkSegments = children.filter((child) => ts.isJsxText(child) && CJK_PATTERN.test(child.getText())).length;
  // 没有任何中文文本片段（只有字符串字面量或表达式）时不聚合，交给逐节点处理。
  if (cjkSegments === 0) return null;
  // 单个中文片段 + 表达式（如「送至 {addressText}」）：仅在变量可安全推断时聚合，
  // 避免把不可推断的属性插值误改成整句 key；否则维持逐节点处理。
  if (cjkSegments < 2 && !ok) return null;
  // 变量名无法安全推断的整句一律降级为「待确认」。
  return ok
    ? { kind: 'translate', text: normalized, expressions }
    : { kind: 'review', text: node.getText().replace(/\s+/g, ' ').trim(), expressions };
}

/**
 * 该 JSX 文本是否只是「被嵌套元素切开的句子碎片」。
 * 例：<Text>我已阅读并同意<Text>《用户协议》</Text>、<Text>《隐私政策》</Text></Text>
 * 这里的「我已阅读并同意」「、」无法单独翻译，应降级为「待确认」由人工合并整句，
 * 避免产出语序错误的碎片 key。只在同级还存在另一个中文文本片段时才判定为碎片。
 */
function isFragmentInsideNestedJsx(node) {
  const parent = node.parent;
  if (!parent || (!ts.isJsxElement(parent) && !ts.isJsxFragment(parent))) return false;
  const children = parent.children;
  if (!children.some((child) => ts.isJsxElement(child) || ts.isJsxFragment(child))) return false;
  const cjkTexts = children.filter((child) => ts.isJsxText(child) && CJK_PATTERN.test(child.getText()));
  return cjkTexts.length >= 2;
}

/**
 * 该字面量是否只是代码逻辑里的关键字（不是界面文案）：
 *   normalized.includes("双层")   → 匹配方法实参
 *   normalizedText.indexOf("省")  → 匹配方法实参
 *   rawStatus === "已完成"        → 比较运算操作数
 *   case "已完成":                → switch 分支
 * 穿透括号 / 条件 / 逻辑包装后再判定，兼容 a ? "x" : "y" 这类写法。
 */
function isKeywordLiteral(node) {
  let current = node;
  while (
    current.parent &&
    (ts.isParenthesizedExpression(current.parent) ||
      ts.isAsExpression(current.parent) ||
      ts.isNonNullExpression(current.parent))
  ) {
    current = current.parent;
  }
  const parent = current.parent;
  if (!parent) return false;
  if (ts.isCaseClause(parent)) return true;
  if (
    ts.isCallExpression(parent) &&
    ts.isPropertyAccessExpression(parent.expression) &&
    MATCH_CALLEE_METHODS.has(parent.expression.name.getText())
  ) {
    return true;
  }
  return ts.isBinaryExpression(parent) && COMPARISON_OPERATORS.has(parent.operatorToken.kind);
}

/** 返回 { kind, text, expressions }；kind 为 translate / review / ignored。 */
function describeNode(node) {
  if (isModuleSpecifier(node)) return null;

  if (ts.isJsxText(node)) {
    const text = readJsxText(node, node.getSourceFile()).trim();
    if (!CJK_PATTERN.test(text)) return null;
    if (isFragmentInsideNestedJsx(node)) return { kind: 'review', text, expressions: [] };
    return { kind: 'translate', text, expressions: [] };
  }

  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    if (!CJK_PATTERN.test(node.text)) return null;
    if (isLoggingArgument(node) || isNonCopyLiteral(node)) return { kind: 'ignored', text: node.getText(), expressions: [] };
    const attribute = jsxAttributeOf(node);
    if (attribute) {
      return { kind: isTextJsxAttribute(attribute) ? 'translate' : 'review', text: node.text, expressions: [] };
    }
    if (isJsxChildExpression(node)) return { kind: 'translate', text: node.text, expressions: [] };
    if (isUiMessageArgument(node)) return { kind: 'translate', text: node.text, expressions: [] };
    const parent = node.parent;
    if (parent && ts.isPropertyAssignment(parent)) {
      const key = parent.name.getText().replace(/^['\"]|['\"]$/g, '');
      return { kind: isTextObjectKey(key) ? 'translate' : 'review', text: node.text, expressions: [] };
    }
    if (isKeywordLiteral(node)) return { kind: 'keyword', text: node.text, expressions: [] };
    return { kind: 'review', text: node.text, expressions: [] };
  }

  if (ts.isTemplateExpression(node)) {
    const converted = convertTemplate(node);
    if (!CJK_PATTERN.test(converted.text)) return null;
    // 模板字面量同样可能是 debugLog / case3dTrace 的日志文案，先按日志排除。
    if (isLoggingArgument(node) || isNonCopyLiteral(node)) return { kind: 'ignored', text: node.getText(), expressions: [] };
    if (isKeywordLiteral(node)) return { kind: 'keyword', text: node.getText(), expressions: [] };
    // 变量名无法安全推断的插值不生成 key，降级为「待确认」由人工处理。
    if (!converted.ok) {
      return { kind: 'review', text: node.getText(), expressions: converted.expressions };
    }
    const base = { text: converted.text, expressions: converted.expressions };
    const attribute = jsxAttributeOf(node);
    if (attribute) {
      return { kind: isTextJsxAttribute(attribute) ? 'translate' : 'review', ...base };
    }
    if (isJsxChildExpression(node)) return { kind: 'translate', ...base };
    if (isUiMessageArgument(node)) return { kind: 'translate', ...base };
    const parent = node.parent;
    if (parent && ts.isPropertyAssignment(parent)) {
      const key = parent.name.getText().replace(/^['\"]|['\"]$/g, '');
      return { kind: isTextObjectKey(key) ? 'translate' : 'review', ...base };
    }
    return { kind: 'review', ...base };
  }

  return null;
}

/** 通用容器标签不参与 key 命名。 */
const GENERIC_TAG_NAMES = new Set([
  'Text',
  'View',
  'ScrollView',
  'Pressable',
  'TouchableOpacity',
  'TouchableHighlight',
  'Fragment',
  'Animated',
]);

/** 过于泛化的局部变量名不参与 key 语义，避免生成 screens.craft.text.text 这类 key。 */
const GENERIC_BASE_NAMES = new Set([
  'text',
  'content',
  'value',
  'item',
  'data',
  'node',
  'element',
  'children',
  'result',
  'props',
  'options',
  'list',
  'config',
  'info',
  'state',
]);

/** 该节点是否承载「渲染出来的文本」，用于决定 key 是否带 .text 后缀。 */
function isRenderedTextNode(node) {
  return ts.isJsxText(node) || isJsxChildExpression(node) || ts.isJsxElement(node) || ts.isJsxFragment(node);
}

/** 推导叶子 key：函数 / 变量名优先，其次 JSX 元素名，最后回退 text。 */
function leafNameFor(node) {
  const attribute = jsxAttributeOf(node);
  const candidate = enclosingBaseName(node);
  const baseName = candidate && !GENERIC_BASE_NAMES.has(candidate.toLowerCase()) ? candidate : null;
  if (baseName) {
    const base = camelize(baseName);
    if (attribute) return base + '.' + camelize(attribute);
    if (isRenderedTextNode(node)) return base + '.text';
    return base;
  }
  const jsx = findAncestor(node, (current) => ts.isJsxElement(current) || ts.isJsxSelfClosingElement(current));
  const tag = jsx ? tagNameOfJsx(jsx) : null;
  // 通用容器标签（Text / View 等）没有语义价值，不参与命名，直接回退到 text。
  if (tag && !GENERIC_TAG_NAMES.has(tag)) {
    const base = camelize(tag);
    if (attribute) return base + '.' + camelize(attribute);
    return base + '.text';
  }
  if (attribute) return camelize(attribute);
  return 'text';
}

function contextFor(node) {
  const jsx = findAncestor(node, (current) => ts.isJsxElement(current) || ts.isJsxSelfClosingElement(current));
  const tag = jsx ? tagNameOfJsx(jsx) : null;
  const attribute = jsxAttributeOf(node);
  if (tag && attribute) return '<' + tag + ' ' + attribute + '=...>';
  if (tag) return '<' + tag + '>';
  const fn = findAncestor(node, (current) => ts.isFunctionLike(current));
  const name = fn ? nameOfDeclaration(fn) : null;
  return name ? name + '()' : 'module';
}

// ---------------------------------------------------------------------------
// 扫描
// ---------------------------------------------------------------------------

function scan(options) {
  for (const extra of options.extraAttrs) {
    const value = extra.trim().toLowerCase();
    if (value) EXTRA_TEXT_KEYS.add(value);
  }

  let files = [];
  for (const relative of SCAN_ROOTS) {
    const dir = path.join(ROOT, relative);
    if (fs.existsSync(dir)) collectFiles(dir, files);
  }
  // 生成型数据文件（行政区划 / 机型别名快照）不是业务文案，收集后统一过滤。
  files = files.filter(
    (file) => !isGeneratedDataFile(path.relative(ROOT, file).split(path.sep).join('/')),
  );
  files.sort();

  const records = [];
  const stats = { files: files.length, translate: 0, review: 0, comments: 0, logs: 0, keywords: 0 };

  for (const file of files) {
    const relativePath = path.relative(ROOT, file).split(path.sep).join('/');
    const source = fs.readFileSync(file, 'utf8');
    const isJsx = file.endsWith('.tsx');
    const sourceFile = ts.createSourceFile(
      relativePath,
      source,
      ts.ScriptTarget.Latest,
      true,
      isJsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );

    stats.comments += countCommentCJK(sourceFile, source);

    // 已被整句聚合收编的子节点「源码区间」：避免同一句话既产出整句 key，
    // 又让 forEachChild 深入子表达式再次产出碎片（如 {ok ? '成功' : '失败'} 里的两个字面量）。
    const mergedChildRanges = [];

    const visit = (node) => {
      const container =
        ts.isJsxElement(node) || ts.isJsxFragment(node) ? describeJsxContainer(node) : null;
      if (container) {
        // describeJsxContainer 只在子节点全为文本 / 表达式时才聚合，整段跳过即可。
        for (const child of node.children) {
          mergedChildRanges.push([child.getStart(sourceFile), child.getEnd()]);
        }
      }
      const nodeStart = node.getStart(sourceFile);
      const alreadyMerged = mergedChildRanges.some(([from, to]) => nodeStart >= from && nodeStart < to);
      const described = container || describeNode(node);
      if (described && !alreadyMerged) {
        if (described.kind === 'ignored') {
          stats.logs += 1;
        } else if (described.kind === 'keyword') {
          stats.keywords += 1;
        } else {
          stats[described.kind] += 1;
          const position = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
          records.push({
            file: relativePath,
            line: position.line + 1,
            namespace: namespaceFor(relativePath),
            leaf: leafNameFor(node),
            kind: described.kind,
            text: described.text,
            expressions: described.expressions,
            context: contextFor(node),
            offset: node.getStart(sourceFile),
          });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }

  stats.ignored = stats.comments + stats.logs + stats.keywords;
  return { records, stats };
}

// ---------------------------------------------------------------------------
// 生成 key 与 common 归并
// ---------------------------------------------------------------------------


/** 该对象是否自有该键（避免命中原型链上的 constructor / toString 等）。 */
function hasOwnKey(target, key) {
  return Object.prototype.hasOwnProperty.call(target, key);
}

/** 把普通对象转成无原型对象，供 JSON 输出使用，避免原型链键被序列化漏掉。 */
function toPlainObject(value) {
  if (typeof value !== 'object' || value === null) return value;
  const plain = {};
  for (const key of Object.keys(value).sort()) plain[key] = toPlainObject(value[key]);
  return plain;
}

/**
 * 把一个 key 值安全写入嵌套对象：
 * - 若中间层已被同名标量占用，则给该层加数字后缀另开兄弟节点，避免互相覆盖；
 * - 若叶子位置已被子对象占用，则给叶子加数字后缀。
 * 返回最终实际写入的 key，保证 key 与 zh-CN.json 结构一致。
 * 内部一律使用无原型对象，避免 constructor / toString 这类段名静默丢 key。
 */
function insertTranslation(tree, key, text) {
  const parts = key.split('.');
  let current = tree;
  for (let i = 0; i < parts.length - 1; i += 1) {
    let segment = parts[i];
    if (typeof current[segment] === 'string') {
      let index = 2;
      while (current[segment + '_' + index] !== undefined) index += 1;
      segment = segment + '_' + index;
      parts[i] = segment;
    }
    if (!hasOwnKey(current, segment)) current[segment] = Object.create(null);
    current = current[segment];
  }
  let leaf = parts[parts.length - 1];
  // 叶子位已被占用时（对象节点，或不同文案的同名标量）加数字后缀，
  // 避免同一 key 承载不同文案而静默覆盖。
  if (hasOwnKey(current, leaf) && (typeof current[leaf] === 'object' || current[leaf] !== text)) {
    let index = 2;
    while (hasOwnKey(current, leaf + '_' + index)) index += 1;
    leaf = leaf + '_' + index;
  }
  current[leaf] = text;
  parts[parts.length - 1] = leaf;
  return parts.join('.');
}

function buildTranslations(records) {
  // 统计同一文案出现在多少个不同文件，决定是否归并到 common.*
  const fileSets = new Map();
  for (const record of records) {
    if (record.kind !== 'translate') continue;
    if (!fileSets.has(record.text)) fileSets.set(record.text, new Set());
    fileSets.get(record.text).add(record.file);
  }

  const ordered = [...records].sort((a, b) =>
    a.file === b.file ? a.offset - b.offset : a.file < b.file ? -1 : 1,
  );

  // 同一作用域（common 或某个模块命名空间）内：相同文案复用同一个 key；
  // 以确定性顺序（路径越深越先写，其余按名称排序）写入，保证重跑结果一致。
  const uniques = new Map();
  for (const record of ordered) {
    if (record.kind !== 'translate') continue;
    const shared = (fileSets.get(record.text) || new Set()).size >= COMMON_MIN_FILES;
    const scope = shared ? 'common' : record.namespace;
    const scopeKey = scope + '\u0000' + record.text;
    if (!uniques.has(scopeKey)) {
      uniques.set(scopeKey, { scope, leaf: record.leaf, text: record.text });
    }
  }

  const pending = [...uniques.values()].sort((a, b) => {
    const depthA = a.leaf.split('.').length;
    const depthB = b.leaf.split('.').length;
    if (depthA !== depthB) return depthB - depthA;
    const keyA = a.scope + '.' + a.leaf;
    const keyB = b.scope + '.' + b.leaf;
    return keyA < keyB ? -1 : keyA > keyB ? 1 : 0;
  });

  const tree = Object.create(null);
  const scopeTextKeys = new Map();
  for (const entry of pending) {
    const finalKey = insertTranslation(tree, entry.scope + '.' + entry.leaf, entry.text);
    scopeTextKeys.set(entry.scope + '\u0000' + entry.text, finalKey);
  }

  const keyed = new Map();
  for (const record of records) {
    if (record.kind !== 'translate') continue;
    const shared = (fileSets.get(record.text) || new Set()).size >= COMMON_MIN_FILES;
    const scope = shared ? 'common' : record.namespace;
    keyed.set(record, scopeTextKeys.get(scope + '\u0000' + record.text));
  }

  return { tree, keyed };
}
function sortDeep(value) {
  return toPlainObject(value);
}

// ---------------------------------------------------------------------------
// 产物输出
// ---------------------------------------------------------------------------

function csvCell(value) {
  const text = String(value === undefined || value === null ? '' : value);
  return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function groupByText(records, keyed, kind) {
  const groups = new Map();
  for (const record of records) {
    if (record.kind !== kind) continue;
    const key = kind === 'translate' ? keyed.get(record) || '' : '';
    const groupKey = key || record.text;
    if (!groups.has(groupKey)) groups.set(groupKey, { key, text: record.text, records: [] });
    groups.get(groupKey).records.push(record);
  }
  return [...groups.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

function escapeMarkdown(value) {
  // 转义表格分隔符与尖括号（裸 JSX 标签会被 Markdown 当 HTML 吞掉），并把单元格内换行折叠为 <br>，避免表格被截断。
  return String(value)
    .replace(/\|/g, '\\|')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r?\n/g, '<br>');
}

function byLocation(a, b) {
  return a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1;
}

function buildMarkdown(records, keyed, stats, localeRelative) {
  const translateGroups = groupByText(records, keyed, 'translate');
  const reviews = records.filter((record) => record.kind === 'review').sort(byLocation);
  const reviewFiles = new Map();
  for (const record of reviews) {
    reviewFiles.set(record.file, (reviewFiles.get(record.file) || 0) + 1);
  }

  const lines = [];
  lines.push('# 中文文案提取清单');
  lines.push('');
  lines.push('本清单由 `scripts/i18n-extract.mjs` 自动生成，请勿手工编辑；改完源码后重新执行 `npm run i18n:extract`。');
  lines.push('');
  lines.push('## 概览');
  lines.push('');
  lines.push('- 扫描文件：' + stats.files + ' 个（' + SCAN_ROOTS.join(' / ') + ' 下的 `.ts|.tsx`）');
  lines.push('- 需翻译：' + stats.translate + ' 处，归并为 ' + translateGroups.length + ' 个 key，已写入 `' + localeRelative + '`');
  lines.push('- 待确认：' + stats.review + ' 处，需人工判定是否为界面文案，完整明细见 `docs/i18n/中文提取清单.csv`');
  lines.push('- 非翻译：' + stats.ignored + ' 处（注释 ' + stats.comments + ' + 日志 ' + stats.logs + ' + 代码关键字 ' + stats.keywords + '，已自动排除）');
  lines.push('- 归并规则：同一文案出现在 ' + COMMON_MIN_FILES + ' 个及以上文件时，统一登记到 `common.*` 命名空间。');
  lines.push('- 插值规则：模板字面量中的变量会转成 i18next 占位符 `{{变量名}}`；变量名不可安全推断时整条降级为「待确认」。');
  lines.push('');
  lines.push('## 需翻译清单（按 key 排序）');
  lines.push('');
  lines.push('| key | 中文原文 | 出现次数 | 位置 |');
  lines.push('| --- | --- | --- | --- |');
  for (const group of translateGroups) {
    const positions = group.records.map((record) => '`' + record.file + ':' + record.line + '`').join('<br>');
    lines.push('| `' + escapeMarkdown(group.key) + '` | ' + escapeMarkdown(group.text) + ' | ' + group.records.length + ' | ' + positions + ' |');
  }
  lines.push('');
  lines.push('## 待确认分布（按文件）');
  lines.push('');
  lines.push('这些中文来自对象字段、变量、函数实参或无法推断变量的插值，可能是 mock 数据、机型 / 行政区字典、映射表，也可能是漏配规则的界面文案。');
  lines.push('');
  lines.push('| 文件 | 待确认条数 |');
  lines.push('| --- | --- |');
  for (const file of [...reviewFiles.keys()].sort()) {
    lines.push('| `' + escapeMarkdown(file) + '` | ' + reviewFiles.get(file) + ' |');
  }
  lines.push('');
  lines.push('### 待确认明细' + (reviews.length > REVIEW_DETAIL_LIMIT ? '（前 ' + REVIEW_DETAIL_LIMIT + ' 条，完整内容见 CSV）' : ''));
  lines.push('');
  lines.push('| 文件 | 行号 | 上下文 | 中文内容 |');
  lines.push('| --- | --- | --- | --- |');
  for (const record of reviews.slice(0, REVIEW_DETAIL_LIMIT)) {
    lines.push(
      '| `' + escapeMarkdown(record.file) + '` | ' + record.line + ' | ' + escapeMarkdown(record.context) + ' | ' + escapeMarkdown(record.text.slice(0, 80)) + ' |',
    );
  }
  lines.push('');
  lines.push('## 规则与边界');
  lines.push('');
  lines.push('- 需翻译判定：JSX 文本、JSX 子表达式，以及命中文案后缀的 JSX 属性 / 对象键（`' + TEXT_KEY_PATTERN.source + '`）。');
  lines.push('- 整句聚合：JSX 子节点若由「中文文本 + 表达式」混排组成（如 <Text>共 {count} 条</Text>），会合并为带 {{变量}} 占位符的整句 key，避免拆成翻译质量差的碎片。');
  lines.push('- 条件渲染：`{loading && 加载中}`、`{ok ? a : b}` 这类穿透条件 / 逻辑包装的文案同样计入需翻译。');
  lines.push('- UI 调用：`Alert.alert`、`showToast`、`showGlobalToast` 的文案实参会直接计入需翻译（其余函数实参仍归「待确认」）。');
  lines.push('- 嵌套元素：外层 JSX 被嵌套元素切成多个中文片段时不产出碎片 key，整块降级为「待确认」（如 `我已阅读并同意<Text>《用户协议》</Text>、`）。');
  lines.push('- 额外按整名匹配的 JSX 属性：' + [...JSX_ATTR_EXACT, ...EXTRA_TEXT_KEYS].sort().join(', ') + '。');
  lines.push('- 自动排除：代码注释、JSDoc、正则字面量、import / export 说明符，以及 console / debugLog / case3dTrace 的日志文案。');
  lines.push('- 代码关键字：`.includes("双层")`、`indexOf("省")`、`status === "已取消"`、`case "已完成"` 这类参与分支判断的中文按关键字排除，翻译它们会破坏逻辑。');
  lines.push('- 非文案上下文：开发期 mock 数据（如 buildDevelopmentMockRemoteOrders）与诊断函数（如 logQualityProfile）里的中文按非文案排除。');
  lines.push('- 生成型数据文件：' + EXCLUDED_FILE_SUFFIXES.join('、') + ' 与 ' + EXCLUDED_FILE_PATTERNS.map((pattern) => '`' + pattern.source + '`').join('、') + ' 整份跳过（行政区划、机型别名快照等这类生成型快照，与界面翻译无关）。');
  lines.push('- 未扫描目录：' + [...EXCLUDED_DIRS].sort().join(', ') + '（含 `assets/case-3d-viewer` H5 查看器、`scripts`、`.codex/skills`、原生工程与文档）。');
  lines.push('- 本轮只做提取，不替换现有文案、不接入 i18n 运行时、不改动任何业务源码。');
  lines.push('');
  return lines.join('\n');
}

function buildCsv(records, keyed) {
  const rows = [['key', '中文原文', '分类', '文件', '行号', '上下文', '是否归并common', '插值表达式']];
  for (const record of [...records].sort(byLocation)) {
    rows.push([
      record.kind === 'translate' ? keyed.get(record) || '' : '',
      record.text,
      KIND_LABELS[record.kind],
      record.file,
      record.line,
      record.context,
      record.kind === 'translate' && String(keyed.get(record) || '').startsWith('common.') ? '是' : '否',
      record.expressions && record.expressions.length ? record.expressions.join(' | ') : '',
    ]);
  }
  // 前置 UTF-8 BOM，避免中文内容在 Excel 中打开时乱码。
  return '\ufeff' + rows.map((row) => row.map(csvCell).join(',')).join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// 入口
// ---------------------------------------------------------------------------

function main() {
  const options = parseArgs(process.argv.slice(2));
  const outDir = options.outDir ? path.resolve(ROOT, options.outDir) : path.join(ROOT, 'i18n');
  const { records, stats } = scan(options);
  const { tree, keyed } = buildTranslations(records);

  const localeDir = path.join(outDir, 'locales');
  const docsDir = path.join(ROOT, 'docs', 'i18n');
  fs.mkdirSync(localeDir, { recursive: true });
  fs.mkdirSync(docsDir, { recursive: true });

  const localeRelative = path.relative(ROOT, path.join(localeDir, 'zh-CN.json')).split(path.sep).join('/');
  fs.writeFileSync(path.join(localeDir, 'zh-CN.json'), JSON.stringify(sortDeep(tree), null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(docsDir, '中文提取清单.md'), buildMarkdown(records, keyed, stats, localeRelative), 'utf8');
  fs.writeFileSync(path.join(docsDir, '中文提取清单.csv'), buildCsv(records, keyed), 'utf8');

  const translateKeys = new Set([...keyed.values()]).size;
  console.log('中文文案提取完成：扫描 ' + stats.files + ' 个文件');
  console.log('  需翻译 ' + stats.translate + ' 处 → ' + translateKeys + ' 个 key（' + localeRelative + '）');
  console.log('  待确认 ' + stats.review + ' 处（见 docs/i18n/中文提取清单.md 与 .csv）');
  console.log('  非翻译 ' + stats.ignored + ' 处（注释 ' + stats.comments + ' / 日志 ' + stats.logs + ' / 关键字 ' + stats.keywords + '，已排除）');
}

main();

