/**
 * 加载期冒烟：不依赖 React 的真实渲染，只验证
 *   - client.js 能被模块加载器工厂展开；
 *   - 两个 slot 注册的 id / key / locale 正确；
 *   - 中英文字典 key 一一对应。
 *
 * 运行：node test/registration.test.mjs
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const sourcePath = fileURLToPath(new URL('../client.js', import.meta.url))
const source = readFileSync(sourcePath, 'utf8')

let loaded = null
globalThis.window = {
  __ModuleLoader__: {
    load(definition) {
      loaded = definition
    },
  },
}

const React = {
  createElement: () => null,
  useState: () => [undefined, () => {}],
  useEffect: () => {},
  useRef: () => ({ current: null }),
  useMemo: (factory) => factory(),
  useCallback: (callback) => callback,
}

new Function('window', source)(globalThis.window)
if (!loaded || loaded.id !== 'dsh-note-wall') throw new Error('loader id mismatch')

const mod = loaded.factory((name) => {
  if (name === 'react') return React
  throw new Error('unexpected require: ' + name)
})

if (mod.name !== 'dsh-note-wall') throw new Error('plugin name mismatch')
if (!Array.isArray(mod.inject) || !mod.inject.includes('slots')) throw new Error('inject must include slots')

const effects = []
const injections = []
const registrations = []
const dictionaries = []

const ctx = {
  effect(callback) {
    const dispose = callback()
    effects.push(dispose)
    return dispose
  },
  locale: {
    register(ns, dicts) {
      dictionaries.push([ns, dicts])
      return () => {}
    },
    bind() {
      return (key) => key
    },
  },
  slots: {
    inject(key, callback) {
      injections.push({ key, callback })
    },
    register(options, component) {
      registrations.push({ options, component })
      return () => {}
    },
  },
}

mod.apply(ctx)

if (dictionaries.length !== 1 || dictionaries[0][0] !== 'note-wall') throw new Error('dictionary registration missing')
if (!dictionaries[0][1].zh || !dictionaries[0][1].en) throw new Error('dictionary locales missing')

if (injections.length !== 2) throw new Error('expected 2 slot injections, got ' + injections.length)
for (const injection of injections) injection.callback()

const list = registrations.find((entry) => entry.options.name === 'sidebar.panellist')
const main = registrations.find((entry) => entry.options.name === 'main')
if (!list || list.options.id !== 'note-wall') throw new Error('sidebar.panellist registration mismatch')
if (typeof list.component !== 'function') throw new Error('panellist glyph component missing')
if (!main || main.options.key !== 'note-wall') throw new Error('main registration mismatch')
if (main.options.locale !== 'note-wall') throw new Error('main locale namespace missing')
if (typeof main.component !== 'function') throw new Error('panel component missing')
if (list.options.label() !== 'panel.title') throw new Error('panellist label thunk mismatch')

const zhKeys = Object.keys(dictionaries[0][1].zh).sort()
const enKeys = Object.keys(dictionaries[0][1].en).sort()
if (zhKeys.join('|') !== enKeys.join('|')) {
  const missing = zhKeys.filter((key) => !(key in dictionaries[0][1].en))
  const extra = enKeys.filter((key) => !(key in dictionaries[0][1].zh))
  throw new Error('dictionary key mismatch missing=' + missing.join(',') + ' extra=' + extra.join(','))
}
if (zhKeys.length < 40) throw new Error('dictionary looks too small: ' + zhKeys.length)

for (const dispose of effects) if (typeof dispose === 'function') dispose()

console.log('registration OK — slots:', registrations.map((entry) => entry.options.name).join(', '))
console.log('dictionary keys:', zhKeys.length)
