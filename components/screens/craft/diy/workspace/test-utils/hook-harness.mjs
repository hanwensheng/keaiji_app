import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

/** 执行生产 Hook，手动推进渲染/effect/focus，不复制业务实现。
 * 这只是可控依赖边界，不是 React 调度器或原生设备生命周期的替代品。 */
export function hookHarness(url, exportName, dependencies, globals = {}) {
  const slots = [];
  let cursor = 0;
  let focused = true;
  let effects = [];
  const changed = (before, next) => !before || before.length !== next.length ||
    before.some((value, index) => !Object.is(value, next[index]));
  const effect = (callback, deps, focus = false) => {
    const index = cursor++;
    const previous = slots[index];
    if (previous && !changed(previous.deps, deps)) return;
    previous?.cleanup?.();
    const slot = { deps, callback, focus };
    slots[index] = slot;
    effects.push(() => { if (!focus || focused) slot.cleanup = callback(); });
  };
  const react = {
    useRef: (initial) => {
      const index = cursor++;
      return slots[index] ?? (slots[index] = { current: initial });
    },
    useState: (initial) => {
      const index = cursor++;
      if (!slots[index]) slots[index] = { value: typeof initial === 'function' ? initial() : initial };
      return [slots[index].value, (value) => { slots[index].value = typeof value === 'function' ? value(slots[index].value) : value; }];
    },
    useCallback: (callback, deps) => {
      const index = cursor++;
      if (!slots[index] || changed(slots[index].deps, deps)) slots[index] = { callback, deps };
      return slots[index].callback;
    },
    useMemo: (factory, deps) => {
      const index = cursor++;
      if (!slots[index] || changed(slots[index].deps, deps)) slots[index] = { value: factory(), deps };
      return slots[index].value;
    },
    useLayoutEffect: effect,
    useEffect: effect,
  };
  const code = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { ...globals, exports, require: (name) => {
    if (name === 'react') return react;
    if (name === 'expo-router') return { useFocusEffect: (callback) => effect(callback, [callback], true) };
    if (!(name in dependencies)) throw new Error('未声明的测试依赖：' + name);
    return dependencies[name];
  } });
  return {
    render: (options, ...args) => {
      cursor = 0;
      effects = [];
      const result = exports[exportName](options, ...args);
      effects.forEach((run) => run());
      return result;
    },
    blur: () => {
      focused = false;
      slots.filter((slot) => slot.focus).forEach((slot) => { slot.cleanup?.(); slot.cleanup = undefined; });
    },
    focus: () => {
      focused = true;
      slots.filter((slot) => slot.focus).forEach((slot) => { slot.cleanup = slot.callback(); });
    },
    unmount: () => slots.forEach((slot) => slot.cleanup?.()),
  };
}

export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((onResolve, onReject) => { resolve = onResolve; reject = onReject; });
  return { promise, resolve, reject };
}

/** 只等待本轮 Promise 工作结束，不用真实截图等待或长 sleep。 */
export const settle = () => new Promise((resolve) => setImmediate(resolve));

export function interactionQueue() {
  const tasks = [];
  return { tasks, runAfterInteractions: (callback) => {
    const task = { callback, cancelled: false, cancel() { this.cancelled = true; } };
    tasks.push(task);
    return task;
  } };
}
