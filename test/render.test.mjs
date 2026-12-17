/**
 * 渲染冒烟：用 react-dom/server 真正渲染面板与图标，覆盖「有便签 / 空墙」
 * 两条初始路径，确保 slot 组件不会在首次渲染时崩溃。
 *
 * 运行：
 *   DSH_REACT_DIR=/path/to/node_modules node test/render.test.mjs
 *
 * 需要一个装了 react 18 与 react-dom 18 的 node_modules；
 * 没有时脚本会跳过（退出码 0）。
 */
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const reactDir = process.env.DSH_REACT_DIR || '/tmp/react-test/node_modules'
if (!existsSync(join(reactDir, 'react')) || !existsSync(join(reactDir, 'react-dom'))) {
  console.log('skip render test: no react/react-dom under ' + reactDir + ' (set DSH_REACT_DIR)')
  process.exit(0)
}

const localRequire = createRequire(join(reactDir, 'index.js'))
const React = localRequire('react')
const { renderToStaticMarkup } = localRequire('react-dom/server')

const source = readFileSync(fileURLToPath(new URL('../client.js', import.meta.url)), 'utf8')

function loadPlugin(notes, draft) {
  const store = new Map()
  store.set('dsh-note-wall.notes.v1', JSON.stringify({ version: 1, notes }))
  store.set('dsh-note-wall.draft.v1', JSON.stringify(draft))

  let loaded = null
  const windowStub = {
    __ModuleLoader__: {
      load(definition) {
        loaded = definition
      },
    },
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => {
        store.set(key, String(value))
      },
    },
  }

  new Function('window', source)(windowStub)
  const mod = loaded.factory((name) => {
    if (name === 'react') return React
    throw new Error('unexpected require: ' + name)
  })

  let Panel = null
  let Glyph = null
  mod.apply({
    effect(callback) {
      return callback()
    },
    locale: {
      register() {
        return () => {}
      },
      bind() {
        return (key) => key
      },
    },
    slots: {
      inject(_key, callback) {
        callback()
      },
      register(options, component) {
        if (options.name === 'main') Panel = component
        if (options.name === 'sidebar.panellist') Glyph = component
        return () => {}
      },
    },
  })
  if (!Panel || !Glyph) throw new Error('components not registered')
  return { Panel, Glyph }
}

const t = (key) => '[' + key + ']'

const seeded = loadPlugin(
  [
    {
      id: 'note-1',
      text: '给便签墙加一个「随手记」入口',
      color: 'sun',
      pinned: true,
      createdAt: Date.now() - 60000,
      updatedAt: Date.now() - 60000,
    },
    {
      id: 'note-2',
      text: '第二张便签\n换行也要保留',
      color: 'sky',
      pinned: false,
      createdAt: Date.now() - 3600000,
      updatedAt: Date.now() - 3600000,
    },
  ],
  { text: '写了一半的灵感', color: 'mint' },
)

const panelHtml = renderToStaticMarkup(React.createElement(seeded.Panel, { t }))
const glyphHtml = renderToStaticMarkup(React.createElement(seeded.Glyph, { size: 16, active: true }))

const checks = [
  ['panel root', panelHtml.includes('dsh-nw-root')],
  ['composer', panelHtml.includes('dsh-nw-composer')],
  ['draft restored', panelHtml.includes('写了一半的灵感')],
  ['first note', panelHtml.includes('给便签墙加一个')],
  ['multiline note', panelHtml.includes('第二张便签')],
  ['pinned state', panelHtml.includes('aria-pressed="true"')],
  ['note color', panelHtml.includes('data-color="sky"')],
  ['note count', panelHtml.includes('>2</span>')],
  ['glyph svg', glyphHtml.startsWith('<svg') && glyphHtml.includes('dsh-nw-glyph')],
  ['no undefined text', !panelHtml.includes('undefined')],
]
for (const [name, ok] of checks) if (!ok) throw new Error('check failed: ' + name)

const empty = loadPlugin([], { text: '', color: 'sun' })
const emptyHtml = renderToStaticMarkup(React.createElement(empty.Panel, { t }))
if (!emptyHtml.includes('dsh-nw-empty')) throw new Error('empty state missing')

console.log('render OK — panel bytes:', panelHtml.length, '| glyph bytes:', glyphHtml.length, '| empty bytes:', emptyHtml.length)
