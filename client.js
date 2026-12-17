/**
 * 便签墙 · 浏览器端。
 *
 * 这个包不参与 Host 业务，只做两件事：
 *   1. 在左侧栏的 `sidebar.panellist` 席位放一个便签图标；
 *   2. 在中央 `main` 席位（key = note-wall）渲染整面便签墙。
 * 侧边栏自身负责按钮、选中态和切面板，所以点图标即打开。
 *
 * 它是手写的 CJS 客户端 bundle：执行时只向 DSH 的模块加载器注册 factory，
 * 组件主体与样式在物化时才运行。只依赖平台共享表里的 react。
 */

window.__ModuleLoader__.load({
  id: 'dsh-note-wall',
  factory: (require) => {
    'use strict'

    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useMemo, useCallback } = React

    const NS = 'note-wall'
    const inject = ['slots', 'locale']

    /** 主面板的 key，同时用作侧边栏列表项的 id。 */
    const PANEL_ID = 'note-wall'
    const STORAGE_KEY = 'dsh-note-wall.notes.v1'
    const DRAFT_KEY = 'dsh-note-wall.draft.v1'
    const STYLE_ID = 'dsh-note-wall-style'
    const SCHEMA_VERSION = 1
    const MAX_NOTES = 500
    const MAX_LENGTH = 4000
    const CLAMP_AT = 240
    const CLAMP_LINES = 9

    const COLOR_IDS = ['sun', 'rose', 'sky', 'mint', 'lilac']
    const ROTATIONS = [-1.1, 0.7, -0.5, 1.1, 0.3, -0.8, 0.9, -0.3]

    // ------------------------------------------------------------------
    // 文案（与 locale/zh.json、locale/en.json 的 meta 分开：这里是界面文案）
    // ------------------------------------------------------------------

    const zh = {
      'panel.title': '便签墙',
      'composer.placeholder': '记下此刻的灵感…',
      'composer.add': '钉上墙',
      'composer.hint': 'Enter 记录 · Shift + Enter 换行',
      'search.placeholder': '搜索便签',
      'filter.label': '便签筛选',
      'filter.all': '全部',
      'filter.pinned': '置顶',
      'filter.result': '筛选结果',
      'count.label': '便签数量',
      'empty.title': '墙上还空着',
      'empty.body': '把刚冒出来的念头写进上面的输入框，它会一直留在这里。',
      'empty.search': '没有找到匹配的便签',
      'empty.searchBody': '换个关键词，或切回「全部」看看。',
      'note.pin': '置顶',
      'note.unpin': '取消置顶',
      'note.copy': '复制内容',
      'note.edit': '编辑',
      'note.editHint': '双击便签内容可编辑',
      'note.delete': '删除',
      'note.save': '保存',
      'note.cancel': '取消',
      'note.expand': '展开',
      'note.collapse': '收起',
      'toast.deleted': '便签已删除',
      'toast.undo': '撤销',
      'toast.copied': '已复制到剪贴板',
      'toast.copyFailed': '复制失败，请手动选择文字',
      'toast.imported': '便签已导入',
      'toast.importFailed': '导入失败：这个文件不是便签数据',
      'toast.exported': '便签已导出',
      'toast.limit': '便签数量已达上限，先清理一些吧',
      'action.export': '导出',
      'action.import': '导入',
      'banner.storage': '本地存储不可用，便签只在本次会话保留。',
      'time.yesterday': '昨天',
      'color.label': '便签颜色',
      'color.sun': '暖黄',
      'color.rose': '玫瑰',
      'color.sky': '天空',
      'color.mint': '薄荷',
      'color.lilac': '丁香',
    }

    const en = {
      'panel.title': 'Note wall',
      'composer.placeholder': 'Capture the thought before it goes…',
      'composer.add': 'Pin it',
      'composer.hint': 'Enter to add · Shift + Enter for a new line',
      'search.placeholder': 'Search notes',
      'filter.label': 'Note filters',
      'filter.all': 'All',
      'filter.pinned': 'Pinned',
      'filter.result': 'Filtered',
      'count.label': 'Note count',
      'empty.title': 'The wall is empty',
      'empty.body': 'Write a thought in the box above and it will stay here.',
      'empty.search': 'No notes match',
      'empty.searchBody': 'Try another keyword, or switch back to All.',
      'note.pin': 'Pin',
      'note.unpin': 'Unpin',
      'note.copy': 'Copy text',
      'note.edit': 'Edit',
      'note.editHint': 'Double-click a note to edit it',
      'note.delete': 'Delete',
      'note.save': 'Save',
      'note.cancel': 'Cancel',
      'note.expand': 'Show more',
      'note.collapse': 'Show less',
      'toast.deleted': 'Note deleted',
      'toast.undo': 'Undo',
      'toast.copied': 'Copied to clipboard',
      'toast.copyFailed': 'Copy failed — select the text manually',
      'toast.imported': 'Notes imported',
      'toast.importFailed': 'Import failed: this file is not note data',
      'toast.exported': 'Notes exported',
      'toast.limit': 'Note limit reached — clear some first',
      'action.export': 'Export',
      'action.import': 'Import',
      'banner.storage': 'Local storage is unavailable; notes will be kept for this session only.',
      'time.yesterday': 'Yesterday',
      'color.label': 'Note color',
      'color.sun': 'Sun',
      'color.rose': 'Rose',
      'color.sky': 'Sky',
      'color.mint': 'Mint',
      'color.lilac': 'Lilac',
    }

    // ------------------------------------------------------------------
    // 样式
    // ------------------------------------------------------------------

    const CSS = `
.dsh-nw-root{position:relative;display:flex;flex-direction:column;flex:1 1 auto;min-height:0;height:100%;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:var(--dsh-font-family-text,var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif));font-size:13px;line-height:1.5;}
.dsh-nw-root,.dsh-nw-root *{box-sizing:border-box;}
.dsh-nw-head{flex:none;display:flex;align-items:center;gap:9px;padding:16px 22px 13px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);}
.dsh-nw-mark{flex:none;display:grid;place-items:center;width:24px;height:24px;border-radius:7px;color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);}
.dsh-nw-title{margin:0;font-size:15px;font-weight:600;line-height:22px;letter-spacing:.1px;color:var(--dsw-alias-label-primary);}
.dsh-nw-count{flex:none;min-width:20px;height:18px;padding:0 6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:18px;text-align:center;font-variant-numeric:tabular-nums;}
.dsh-nw-spacer{flex:1;min-width:0;}
.dsh-nw-toolbtn{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:1;cursor:pointer;transition:background-color .15s ease,color .15s ease;}
.dsh-nw-toolbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary);}
.dsh-nw-toolbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}
.dsh-nw-file{display:none;}
.dsh-nw-body{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:18px 22px 32px;scrollbar-width:thin;}
.dsh-nw-body::-webkit-scrollbar{width:8px;}
.dsh-nw-body::-webkit-scrollbar-thumb{border-radius:999px;background:var(--dsw-alias-scrollbar-bg-l2,rgba(0,0,0,.16));}
.dsh-nw-inner{width:100%;max-width:1180px;margin:0 auto;}
.dsh-nw-banner{margin-bottom:12px;padding:8px 11px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 32%,transparent);border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 8%,transparent);color:var(--dsw-alias-state-warn-primary);font-size:12px;line-height:18px;}

.dsh-nw-composer{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:11px 12px 9px;box-shadow:0 1px 2px rgba(15,23,42,.04);transition:border-color .15s ease,box-shadow .15s ease;}
.dsh-nw-composer[data-focused="true"]{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 70%,var(--dsw-alias-border-l1));box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent);}
.dsh-nw-textarea{display:block;width:100%;min-height:44px;max-height:200px;padding:0;border:0;outline:none;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13.5px;line-height:1.6;resize:none;overflow-y:auto;}
.dsh-nw-textarea::placeholder{color:var(--dsw-alias-label-tertiary,#8f959e);}
.dsh-nw-composer-foot{display:flex;align-items:center;gap:10px;margin-top:8px;}
.dsh-nw-swatches{display:flex;align-items:center;gap:6px;flex:none;}
.dsh-nw-dot{position:relative;display:grid;place-items:center;width:18px;height:18px;padding:0;border:1px solid var(--nw-edge);border-radius:50%;background:var(--nw-paper);color:var(--nw-ink);font:inherit;cursor:pointer;transition:transform .12s ease,box-shadow .12s ease;}
.dsh-nw-dot:hover{transform:scale(1.12);}
.dsh-nw-dot[data-on="true"]{box-shadow:0 0 0 2px var(--dsw-alias-bg-layer-1),0 0 0 3.5px color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,transparent);}
.dsh-nw-dot:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;}
.dsh-nw-hint{flex:1;min-width:0;text-align:right;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#8f959e);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.dsh-nw-add{flex:none;display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 13px;border:0;border-radius:7px;background:var(--dsw-alias-brand-primary);color:#fff;font:inherit;font-size:12px;font-weight:600;line-height:1;cursor:pointer;transition:filter .15s ease,opacity .15s ease;}
.dsh-nw-add:hover{filter:brightness(1.06);}
.dsh-nw-add:disabled{opacity:.42;cursor:default;filter:none;}
.dsh-nw-add:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;}

.dsh-nw-toolbar{display:flex;align-items:center;gap:10px;margin:14px 0 13px;flex-wrap:wrap;}
.dsh-nw-search{position:relative;display:flex;align-items:center;flex:1 1 180px;min-width:160px;max-width:340px;height:30px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-tertiary,#8f959e);padding:0 9px;gap:6px;transition:border-color .15s ease;}
.dsh-nw-search:focus-within{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,transparent);}
.dsh-nw-searchinput{flex:1;min-width:0;height:100%;padding:0;border:0;outline:none;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;}
.dsh-nw-searchinput::placeholder{color:var(--dsw-alias-label-tertiary,#8f959e);}
.dsh-nw-searchinput::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none;}
.dsh-nw-tabs{display:flex;align-items:center;gap:2px;padding:2px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);}
.dsh-nw-tab{height:24px;padding:0 11px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:1;cursor:pointer;transition:background-color .12s ease,color .12s ease;}
.dsh-nw-tab:hover{color:var(--dsw-alias-label-primary);}
.dsh-nw-tab[data-on="true"]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-weight:600;box-shadow:0 1px 2px rgba(15,23,42,.08);}
.dsh-nw-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}
.dsh-nw-result{font-size:11px;color:var(--dsw-alias-label-tertiary,#8f959e);white-space:nowrap;}

.dsh-nw-wall{display:grid;grid-template-columns:repeat(auto-fill,minmax(214px,1fr));gap:14px;align-items:start;}
.dsh-nw-note{--nw-rot:0deg;position:relative;display:flex;flex-direction:column;min-width:0;min-height:136px;padding:13px 14px 9px;border:1px solid var(--nw-edge);border-radius:10px;background:var(--nw-paper);color:var(--nw-ink);box-shadow:0 2px 6px rgba(24,28,40,.07),0 1px 1px rgba(24,28,40,.04);transform:rotate(var(--nw-rot));transition:transform .18s ease,box-shadow .18s ease;}
@media (hover:hover){.dsh-nw-note:hover{transform:rotate(0deg) translateY(-2px);box-shadow:0 12px 26px rgba(24,28,40,.14);z-index:2;}}
.dsh-nw-note-text{flex:1;min-width:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.58;letter-spacing:.1px;user-select:text;cursor:text;}
.dsh-nw-note-text[data-clamped="true"]{display:-webkit-box;-webkit-line-clamp:9;-webkit-box-orient:vertical;overflow:hidden;}
.dsh-nw-more{align-self:flex-start;margin-top:5px;padding:0;border:0;background:transparent;color:inherit;font:inherit;font-size:11px;line-height:16px;opacity:.7;cursor:pointer;text-decoration:underline;text-underline-offset:2px;}
.dsh-nw-more:hover{opacity:1;}
.dsh-nw-foot{display:flex;align-items:center;gap:2px;margin-top:9px;padding-top:6px;border-top:1px solid color-mix(in srgb,var(--nw-ink) 13%,transparent);font-size:10.5px;line-height:16px;color:color-mix(in srgb,var(--nw-ink) 62%,transparent);}
.dsh-nw-time{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums;}
.dsh-nw-act{display:grid;place-items:center;flex:none;width:22px;height:22px;padding:0;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;cursor:pointer;opacity:.48;transition:background-color .12s ease,opacity .12s ease;}
.dsh-nw-note:hover .dsh-nw-act,.dsh-nw-act:focus-visible{opacity:.95;}
.dsh-nw-act:hover{background:color-mix(in srgb,var(--nw-ink) 12%,transparent);}
.dsh-nw-act:focus-visible{outline:2px solid var(--nw-ink);outline-offset:1px;opacity:1;}
.dsh-nw-act[data-on="true"]{opacity:1;color:var(--nw-accent);}
.dsh-nw-edit{display:flex;flex-direction:column;gap:7px;flex:1;min-width:0;}
.dsh-nw-editbox{width:100%;min-height:96px;padding:6px 7px;border:1px solid color-mix(in srgb,var(--nw-ink) 26%,transparent);border-radius:7px;background:color-mix(in srgb,#fff 52%,var(--nw-paper));color:var(--nw-ink);font:inherit;font-size:13px;line-height:1.55;resize:vertical;outline:none;}
.dsh-nw-editbox:focus{border-color:color-mix(in srgb,var(--nw-ink) 48%,transparent);}
.dsh-nw-editbtns{display:flex;gap:6px;}
.dsh-nw-mini{height:24px;padding:0 9px;border:1px solid color-mix(in srgb,var(--nw-ink) 28%,transparent);border-radius:6px;background:transparent;color:var(--nw-ink);font:inherit;font-size:11.5px;line-height:1;cursor:pointer;}
.dsh-nw-mini:hover{background:color-mix(in srgb,var(--nw-ink) 10%,transparent);}
.dsh-nw-mini:disabled{opacity:.45;cursor:default;background:transparent;}
.dsh-nw-mini-primary{border-color:transparent;background:var(--nw-ink);color:var(--nw-paper);font-weight:600;}
.dsh-nw-mini-primary:hover{filter:brightness(1.08);background:var(--nw-ink);}
.dsh-nw-mini:focus-visible{outline:2px solid var(--nw-ink);outline-offset:1px;}

.dsh-nw-note[data-color="sun"],.dsh-nw-dot[data-color="sun"]{--nw-paper:#fdf1bd;--nw-ink:#5b4508;--nw-edge:#efdfa1;--nw-accent:#b9840f;}
.dsh-nw-note[data-color="rose"],.dsh-nw-dot[data-color="rose"]{--nw-paper:#fbd9e5;--nw-ink:#64243c;--nw-edge:#f0bed1;--nw-accent:#c9436f;}
.dsh-nw-note[data-color="sky"],.dsh-nw-dot[data-color="sky"]{--nw-paper:#d8e9fd;--nw-ink:#173f68;--nw-edge:#bcd7f4;--nw-accent:#2f74c0;}
.dsh-nw-note[data-color="mint"],.dsh-nw-dot[data-color="mint"]{--nw-paper:#d9f0d9;--nw-ink:#1d4727;--nw-edge:#bde0bd;--nw-accent:#2e8b4f;}
.dsh-nw-note[data-color="lilac"],.dsh-nw-dot[data-color="lilac"]{--nw-paper:#e6ddfb;--nw-ink:#3c2c69;--nw-edge:#d2c4f2;--nw-accent:#6b4fc4;}
body[data-ds-dark-theme] .dsh-nw-note[data-color="sun"],body[data-ds-dark-theme] .dsh-nw-dot[data-color="sun"]{--nw-paper:#3e3823;--nw-ink:#f2e5b4;--nw-edge:#574f30;--nw-accent:#e3c063;}
body[data-ds-dark-theme] .dsh-nw-note[data-color="rose"],body[data-ds-dark-theme] .dsh-nw-dot[data-color="rose"]{--nw-paper:#3f2833;--nw-ink:#f6d7e3;--nw-edge:#59394a;--nw-accent:#ef97b6;}
body[data-ds-dark-theme] .dsh-nw-note[data-color="sky"],body[data-ds-dark-theme] .dsh-nw-dot[data-color="sky"]{--nw-paper:#1f3044;--nw-ink:#d6e8fb;--nw-edge:#2f4560;--nw-accent:#8dc0f2;}
body[data-ds-dark-theme] .dsh-nw-note[data-color="mint"],body[data-ds-dark-theme] .dsh-nw-dot[data-color="mint"]{--nw-paper:#22352a;--nw-ink:#d9f0dc;--nw-edge:#33493b;--nw-accent:#8fd0a2;}
body[data-ds-dark-theme] .dsh-nw-note[data-color="lilac"],body[data-ds-dark-theme] .dsh-nw-dot[data-color="lilac"]{--nw-paper:#2f2a45;--nw-ink:#e5dcfb;--nw-edge:#443c62;--nw-accent:#b6a1ee;}

.dsh-nw-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:56px 16px 64px;color:var(--dsw-alias-label-tertiary,#8f959e);}
.dsh-nw-empty-art{color:var(--dsw-alias-label-tertiary,#8f959e);opacity:.75;margin-bottom:10px;}
.dsh-nw-empty-title{font-size:13.5px;font-weight:600;line-height:20px;color:var(--dsw-alias-label-secondary);}
.dsh-nw-empty-body{margin-top:4px;max-width:300px;font-size:12px;line-height:19px;}

.dsh-nw-toast{position:absolute;left:50%;bottom:18px;z-index:6;display:flex;align-items:center;gap:12px;max-width:calc(100% - 32px);padding:8px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);box-shadow:0 16px 40px rgba(15,23,42,.18),0 2px 8px rgba(15,23,42,.08);font-size:12px;line-height:18px;transform:translateX(-50%);animation:dsh-nw-toast-in .16s ease-out;}
.dsh-nw-toast-text{min-width:0;overflow:hidden;text-overflow:ellipsis;}
.dsh-nw-toast-action{flex:none;padding:0;border:0;background:transparent;color:var(--dsw-alias-brand-primary);font:inherit;font-size:12px;font-weight:600;cursor:pointer;text-decoration:underline;text-underline-offset:2px;}
.dsh-nw-toast-action:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;}
.dsh-nw-toast[data-kind="error"]{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,transparent);}
.dsh-nw-toast[data-kind="error"] .dsh-nw-toast-text{color:var(--dsw-alias-state-error-primary);}
@keyframes dsh-nw-toast-in{from{opacity:0;transform:translate(-50%,6px);}to{opacity:1;transform:translate(-50%,0);}}

@media (max-width:820px){
  .dsh-nw-head{padding:12px 14px 11px;}
  .dsh-nw-body{padding:14px 14px 26px;}
  .dsh-nw-toolbtn-label{display:none;}
  .dsh-nw-toolbtn{width:28px;justify-content:center;padding:0;}
  .dsh-nw-wall{grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:10px;}
  .dsh-nw-hint{display:none;}
}
@media (prefers-reduced-motion:reduce){
  .dsh-nw-note,.dsh-nw-dot,.dsh-nw-add,.dsh-nw-toolbtn{transition:none;}
  .dsh-nw-note{transform:none;}
  .dsh-nw-toast{animation:none;}
}
`

    // ------------------------------------------------------------------
    // 图标
    // ------------------------------------------------------------------

    function svgProps(size) {
      return {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
      }
    }

    function NoteGlyph({ size = 18, active = false }) {
      return h(
        'svg',
        Object.assign(svgProps(size), { className: 'dsh-nw-glyph' }),
        h('path', {
          d: 'M6 3.6h8.1l4.3 4.4V20a1.6 1.6 0 0 1-1.6 1.6H6A1.6 1.6 0 0 1 4.4 20V5.2A1.6 1.6 0 0 1 6 3.6Z',
          fill: active ? 'currentColor' : 'none',
          fillOpacity: active ? 0.16 : 0,
        }),
        h('path', { d: 'M14.1 3.6v4.4h4.3' }),
        h('path', { d: 'M8.2 12.2h6.4' }),
        h('path', { d: 'M8.2 15.5h4.4' }),
      )
    }

    function SearchIcon({ size = 14 }) {
      return h(
        'svg',
        svgProps(size),
        h('circle', { cx: 10.5, cy: 10.5, r: 6 }),
        h('path', { d: 'M15.1 15.1 19.5 19.5' }),
      )
    }

    function PlusIcon({ size = 13 }) {
      return h('svg', svgProps(size), h('path', { d: 'M12 5.2v13.6M5.2 12h13.6' }))
    }

    function StarIcon({ size = 13, filled = false }) {
      return h(
        'svg',
        Object.assign(svgProps(size), { fill: filled ? 'currentColor' : 'none' }),
        h('path', {
          d: 'M12 3.8l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8Z',
        }),
      )
    }

    function CopyIcon({ size = 13 }) {
      return h(
        'svg',
        svgProps(size),
        h('rect', { x: 9.2, y: 9.2, width: 10.8, height: 10.8, rx: 2.2 }),
        h('path', { d: 'M15 6.4V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h.4' }),
      )
    }

    function TrashIcon({ size = 13 }) {
      return h(
        'svg',
        svgProps(size),
        h('path', { d: 'M4.2 6.8h15.6' }),
        h('path', { d: 'M9.2 6.8V4.9h5.6v1.9' }),
        h('path', { d: 'M6.4 6.8l.8 12.3a1.5 1.5 0 0 0 1.5 1.4h6.6a1.5 1.5 0 0 0 1.5-1.4l.8-12.3' }),
        h('path', { d: 'M10.2 10.6v6.1M13.8 10.6v6.1' }),
      )
    }

    function EditIcon({ size = 13 }) {
      return h(
        'svg',
        svgProps(size),
        h('path', { d: 'M4.4 19.6h3.9L19 9a2.1 2.1 0 0 0-3-3L5.4 16.6v3Z' }),
        h('path', { d: 'M14.4 7.6l2 2' }),
      )
    }

    function DownloadIcon({ size = 14 }) {
      return h(
        'svg',
        svgProps(size),
        h('path', { d: 'M12 3.8v10.8' }),
        h('path', { d: 'M7.7 10.4 12 14.7l4.3-4.3' }),
        h('path', { d: 'M4.6 19.4h14.8' }),
      )
    }

    function UploadIcon({ size = 14 }) {
      return h(
        'svg',
        svgProps(size),
        h('path', { d: 'M12 15.2V4.4' }),
        h('path', { d: 'M7.7 8.7 12 4.4l4.3 4.3' }),
        h('path', { d: 'M4.6 19.4h14.8' }),
      )
    }

    function CheckIcon({ size = 10 }) {
      return h('svg', Object.assign(svgProps(size), { strokeWidth: 2.4 }), h('path', { d: 'M4.6 12.4 9.4 17 19.4 6.8' }))
    }

    function EmptyArt() {
      return h(
        'svg',
        {
          width: 56,
          height: 56,
          viewBox: '0 0 56 56',
          fill: 'none',
          'aria-hidden': 'true',
          focusable: 'false',
        },
        h('rect', {
          x: 8,
          y: 10,
          width: 33,
          height: 34,
          rx: 6,
          stroke: 'currentColor',
          strokeWidth: 1.6,
          opacity: 0.45,
        }),
        h('path', {
          d: 'M17 22h15M17 29h15M17 36h9',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
          opacity: 0.5,
        }),
        h('path', {
          d: 'M42 29.5l2.1 4.4 4.4 2.1-4.4 2.1-2.1 4.4-2.1-4.4-4.4-2.1 4.4-2.1z',
          fill: 'currentColor',
          opacity: 0.7,
        }),
      )
    }

    // ------------------------------------------------------------------
    // 工具
    // ------------------------------------------------------------------

    function translate(t) {
      return (key) => {
        const value = typeof t === 'function' ? t(key) : undefined
        return typeof value === 'string' && value !== '' ? value : zh[key] || key
      }
    }

    function pad2(value) {
      return value < 10 ? '0' + value : String(value)
    }

    function safeGet(key) {
      try {
        return window.localStorage.getItem(key)
      } catch {
        return null
      }
    }

    function safeSet(key, value) {
      try {
        window.localStorage.setItem(key, value)
        return true
      } catch {
        return false
      }
    }

    function makeId() {
      try {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
          return crypto.randomUUID()
        }
      } catch {
        /* 某些环境禁用 crypto，退回时间戳随机串 */
      }
      return 'nw-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
    }

    function normalizeNote(raw) {
      if (!raw || typeof raw !== 'object') return null
      const text = typeof raw.text === 'string' ? raw.text.replace(/\r\n/g, '\n').slice(0, MAX_LENGTH) : ''
      if (!text.trim()) return null
      const now = Date.now()
      const createdAt = Number.isFinite(raw.createdAt) ? Math.trunc(raw.createdAt) : now
      const updatedAt = Number.isFinite(raw.updatedAt) ? Math.trunc(raw.updatedAt) : createdAt
      return {
        id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
        text,
        color: COLOR_IDS.indexOf(raw.color) >= 0 ? raw.color : 'sun',
        pinned: raw.pinned === true,
        createdAt,
        updatedAt,
      }
    }

    function normalizeNotes(raw) {
      const list = Array.isArray(raw) ? raw : raw && Array.isArray(raw.notes) ? raw.notes : []
      const seen = new Set()
      const notes = []
      for (const item of list) {
        const note = normalizeNote(item)
        if (!note) continue
        if (seen.has(note.id)) note.id = makeId()
        seen.add(note.id)
        notes.push(note)
        if (notes.length >= MAX_NOTES) break
      }
      return notes
    }

    function readNotes() {
      const raw = safeGet(STORAGE_KEY)
      if (!raw) return []
      try {
        return normalizeNotes(JSON.parse(raw))
      } catch {
        // 数据坏了也别直接覆盖：留一份原文，方便之后人工找回。
        safeSet(STORAGE_KEY + '.corrupt', raw)
        return []
      }
    }

    function normalizeDraft(raw) {
      const draft = { text: '', color: 'sun' }
      if (!raw || typeof raw !== 'object') return draft
      if (typeof raw.text === 'string') draft.text = raw.text.slice(0, MAX_LENGTH)
      if (COLOR_IDS.indexOf(raw.color) >= 0) draft.color = raw.color
      return draft
    }

    function readDraft() {
      const raw = safeGet(DRAFT_KEY)
      if (!raw) return normalizeDraft(null)
      try {
        return normalizeDraft(JSON.parse(raw))
      } catch {
        return normalizeDraft(null)
      }
    }

    function visibleNotes(notes, query, tab) {
      const keyword = query.trim().toLowerCase()
      return notes
        .filter((note) => tab !== 'pinned' || note.pinned)
        .filter((note) => keyword === '' || note.text.toLowerCase().indexOf(keyword) !== -1)
        .sort(
          (left, right) =>
            (right.pinned ? 1 : 0) - (left.pinned ? 1 : 0) || right.updatedAt - left.updatedAt,
        )
    }

    function mergeNotes(current, incoming) {
      const seen = new Set(current.map((note) => note.id))
      const merged = current.slice()
      for (const note of incoming) {
        if (seen.has(note.id)) {
          const existing = merged.find((candidate) => candidate.id === note.id)
          if (existing && existing.text === note.text) continue
          const copy = Object.assign({}, note, { id: makeId() })
          seen.add(copy.id)
          merged.unshift(copy)
        } else {
          seen.add(note.id)
          merged.unshift(note)
        }
      }
      return merged.slice(0, MAX_NOTES)
    }

    function formatStamp(timestamp, nowMs, tr) {
      const date = new Date(timestamp)
      const now = new Date(nowMs)
      const clock = pad2(date.getHours()) + ':' + pad2(date.getMinutes())
      const sameDay =
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth() &&
        date.getDate() === now.getDate()
      if (sameDay) return clock
      const yesterday = new Date(now)
      yesterday.setDate(yesterday.getDate() - 1)
      const wasYesterday =
        date.getFullYear() === yesterday.getFullYear() &&
        date.getMonth() === yesterday.getMonth() &&
        date.getDate() === yesterday.getDate()
      if (wasYesterday) return tr('time.yesterday') + ' ' + clock
      if (date.getFullYear() === now.getFullYear()) {
        return date.getMonth() + 1 + '/' + date.getDate() + ' ' + clock
      }
      return date.getFullYear() + '/' + (date.getMonth() + 1) + '/' + date.getDate()
    }

    function rotationFor(id) {
      let hash = 0
      for (let index = 0; index < id.length; index += 1) {
        hash = (hash * 31 + id.charCodeAt(index)) >>> 0
      }
      return ROTATIONS[hash % ROTATIONS.length]
    }

    function fallbackCopy(text) {
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.top = '-1000px'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const ok = document.execCommand('copy')
        document.body.removeChild(area)
        return ok
      } catch {
        return false
      }
    }

    function copyText(text) {
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          return navigator.clipboard
            .writeText(text)
            .then(() => true)
            .catch(() => fallbackCopy(text))
        }
      } catch {
        /* 落到兼容实现 */
      }
      return Promise.resolve(fallbackCopy(text))
    }

    function useToast() {
      const [toast, setToast] = useState(null)
      const timer = useRef(0)

      const dismiss = useCallback(() => {
        window.clearTimeout(timer.current)
        setToast(null)
      }, [])

      const show = useCallback((next) => {
        window.clearTimeout(timer.current)
        setToast(next)
        timer.current = window.setTimeout(() => setToast(null), next && next.duration ? next.duration : 3200)
      }, [])

      useEffect(() => () => window.clearTimeout(timer.current), [])

      return [toast, show, dismiss]
    }

    // ------------------------------------------------------------------
    // 组件
    // ------------------------------------------------------------------

    function Composer({ draft, onChange, onSubmit, t }) {
      const tr = translate(t)
      const areaRef = useRef(null)
      const [focused, setFocused] = useState(false)

      useEffect(() => {
        const area = areaRef.current
        if (!area) return
        const frame = window.requestAnimationFrame(() => {
          if (area.isConnected) area.focus({ preventScroll: true })
        })
        return () => window.cancelAnimationFrame(frame)
      }, [])

      useEffect(() => {
        const area = areaRef.current
        if (!area) return
        area.style.height = 'auto'
        area.style.height = Math.min(200, Math.max(44, area.scrollHeight)) + 'px'
      }, [draft.text])

      const submit = () => {
        onSubmit()
        const area = areaRef.current
        if (area) area.focus({ preventScroll: true })
      }

      const onKeyDown = (event) => {
        const composing = event.nativeEvent && event.nativeEvent.isComposing
        if (event.key === 'Enter' && !event.shiftKey && !composing) {
          event.preventDefault()
          submit()
        }
      }

      const pickColor = (color) => {
        onChange(Object.assign({}, draft, { color }))
        const area = areaRef.current
        if (area) area.focus({ preventScroll: true })
      }

      const canSubmit = draft.text.trim().length > 0

      return h(
        'div',
        { className: 'dsh-nw-composer', 'data-focused': focused ? 'true' : 'false' },
        h('textarea', {
          ref: areaRef,
          className: 'dsh-nw-textarea',
          value: draft.text,
          maxLength: MAX_LENGTH,
          rows: 2,
          spellCheck: false,
          placeholder: tr('composer.placeholder'),
          'aria-label': tr('composer.placeholder'),
          onChange: (event) => onChange(Object.assign({}, draft, { text: event.target.value })),
          onKeyDown,
          onFocus: () => setFocused(true),
          onBlur: () => setFocused(false),
        }),
        h(
          'div',
          { className: 'dsh-nw-composer-foot' },
          h(
            'div',
            { className: 'dsh-nw-swatches', role: 'group', 'aria-label': tr('color.label') },
            COLOR_IDS.map((color) =>
              h(
                'button',
                {
                  key: color,
                  type: 'button',
                  className: 'dsh-nw-dot',
                  'data-color': color,
                  'data-on': draft.color === color ? 'true' : 'false',
                  'aria-label': tr('color.' + color),
                  'aria-pressed': draft.color === color,
                  title: tr('color.' + color),
                  onClick: () => pickColor(color),
                },
                draft.color === color ? h(CheckIcon, { size: 10 }) : null,
              ),
            ),
          ),
          h('span', { className: 'dsh-nw-hint' }, tr('composer.hint')),
          h(
            'button',
            {
              type: 'button',
              className: 'dsh-nw-add',
              disabled: !canSubmit,
              onClick: submit,
              title: tr('composer.add'),
            },
            h(PlusIcon, { size: 13 }),
            h('span', null, tr('composer.add')),
          ),
        ),
      )
    }

    function NoteCard({ note, now, onUpdate, onDelete, onCopy, t }) {
      const tr = translate(t)
      const [editing, setEditing] = useState(false)
      const [expanded, setExpanded] = useState(false)
      const [draft, setDraft] = useState(note.text)
      const editRef = useRef(null)

      useEffect(() => {
        if (!editing) setDraft(note.text)
      }, [note.text, editing])

      useEffect(() => {
        if (!editing) return
        const area = editRef.current
        if (!area) return
        area.focus({ preventScroll: true })
        area.setSelectionRange(area.value.length, area.value.length)
      }, [editing])

      const beginEdit = () => {
        setDraft(note.text)
        setEditing(true)
      }

      const cancelEdit = () => {
        setEditing(false)
        setDraft(note.text)
      }

      const saveEdit = () => {
        const text = draft.replace(/\r\n/g, '\n').trim()
        if (!text) return
        onUpdate(note.id, { text })
        setEditing(false)
      }

      const needsClamp = note.text.length > CLAMP_AT || note.text.split('\n').length > CLAMP_LINES
      const clamped = needsClamp && !expanded

      const body = editing
        ? h(
            'div',
            { className: 'dsh-nw-edit' },
            h('textarea', {
              ref: editRef,
              className: 'dsh-nw-editbox',
              value: draft,
              maxLength: MAX_LENGTH,
              'aria-label': tr('note.edit'),
              onChange: (event) => setDraft(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  cancelEdit()
                } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault()
                  saveEdit()
                }
              },
            }),
            h(
              'div',
              { className: 'dsh-nw-editbtns' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsh-nw-mini dsh-nw-mini-primary',
                  onClick: saveEdit,
                  disabled: draft.trim().length === 0,
                },
                tr('note.save'),
              ),
              h('button', { type: 'button', className: 'dsh-nw-mini', onClick: cancelEdit }, tr('note.cancel')),
            ),
          )
        : [
            h(
              'div',
              {
                key: 'text',
                className: 'dsh-nw-note-text',
                'data-clamped': clamped ? 'true' : 'false',
                title: tr('note.editHint'),
                onDoubleClick: beginEdit,
              },
              note.text,
            ),
            needsClamp
              ? h(
                  'button',
                  {
                    key: 'more',
                    type: 'button',
                    className: 'dsh-nw-more',
                    onClick: () => setExpanded((value) => !value),
                  },
                  expanded ? tr('note.collapse') : tr('note.expand'),
                )
              : null,
          ]

      return h(
        'article',
        {
          className: 'dsh-nw-note',
          'data-color': note.color,
          style: { '--nw-rot': rotationFor(note.id) + 'deg' },
        },
        body,
        h(
          'div',
          { className: 'dsh-nw-foot' },
          h('span', { className: 'dsh-nw-time', title: new Date(note.updatedAt).toLocaleString() }, formatStamp(note.updatedAt, now, tr)),
          h(
            'button',
            {
              type: 'button',
              className: 'dsh-nw-act',
              'data-on': note.pinned ? 'true' : 'false',
              'aria-pressed': note.pinned,
              'aria-label': note.pinned ? tr('note.unpin') : tr('note.pin'),
              title: note.pinned ? tr('note.unpin') : tr('note.pin'),
              onClick: () => onUpdate(note.id, { pinned: !note.pinned }),
            },
            h(StarIcon, { size: 13, filled: note.pinned }),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dsh-nw-act',
              'aria-label': tr('note.copy'),
              title: tr('note.copy'),
              onClick: () => onCopy(note),
            },
            h(CopyIcon, { size: 13 }),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dsh-nw-act',
              'aria-label': tr('note.edit'),
              title: tr('note.edit'),
              onClick: beginEdit,
            },
            h(EditIcon, { size: 13 }),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dsh-nw-act',
              'aria-label': tr('note.delete'),
              title: tr('note.delete'),
              onClick: () => onDelete(note),
            },
            h(TrashIcon, { size: 13 }),
          ),
        ),
      )
    }

    function EmptyState({ mode, t }) {
      const tr = translate(t)
      const searching = mode === 'search'
      return h(
        'div',
        { className: 'dsh-nw-empty' },
        h('div', { className: 'dsh-nw-empty-art' }, h(EmptyArt, null)),
        h('p', { className: 'dsh-nw-empty-title' }, searching ? tr('empty.search') : tr('empty.title')),
        h('p', { className: 'dsh-nw-empty-body' }, searching ? tr('empty.searchBody') : tr('empty.body')),
      )
    }

    function NoteWallPanel(props) {
      const tr = translate(props.t)
      const [notes, setNotes] = useState(readNotes)
      const [draft, setDraft] = useState(readDraft)
      const [query, setQuery] = useState('')
      const [tab, setTab] = useState('all')
      const [storageBroken, setStorageBroken] = useState(false)
      const [toast, showToast, dismissToast] = useToast()
      const fileRef = useRef(null)
      const bodyRef = useRef(null)

      useEffect(() => {
        const ok = safeSet(STORAGE_KEY, JSON.stringify({ version: SCHEMA_VERSION, notes }))
        setStorageBroken(!ok)
      }, [notes])

      useEffect(() => {
        const timer = window.setTimeout(() => {
          safeSet(DRAFT_KEY, JSON.stringify(draft))
        }, 220)
        return () => window.clearTimeout(timer)
      }, [draft])

      useEffect(() => {
        const onStorage = (event) => {
          if (event.key !== STORAGE_KEY) return
          if (event.newValue === null) {
            setNotes([])
            return
          }
          try {
            setNotes(normalizeNotes(JSON.parse(event.newValue)))
          } catch {
            /* 其他窗口写入了坏数据，保留当前内容 */
          }
        }
        window.addEventListener('storage', onStorage)
        return () => window.removeEventListener('storage', onStorage)
      }, [])

      const shown = useMemo(() => visibleNotes(notes, query, tab), [notes, query, tab])
      const now = Date.now()

      const addNote = () => {
        const text = draft.text.replace(/\r\n/g, '\n').trim()
        if (!text) return
        if (notes.length >= MAX_NOTES) {
          showToast({ kind: 'error', text: tr('toast.limit') })
          return
        }
        const timestamp = Date.now()
        const note = {
          id: makeId(),
          text,
          color: draft.color,
          pinned: false,
          createdAt: timestamp,
          updatedAt: timestamp,
        }
        setNotes((previous) => [note].concat(previous))
        setDraft((previous) => Object.assign({}, previous, { text: '' }))
        if (bodyRef.current) bodyRef.current.scrollTo({ top: 0, behavior: 'smooth' })
      }

      const updateNote = (id, patch) => {
        setNotes((previous) =>
          previous.map((note) =>
            note.id === id ? Object.assign({}, note, patch, { updatedAt: Date.now() }) : note,
          ),
        )
      }

      const deleteNote = (note) => {
        setNotes((previous) => previous.filter((candidate) => candidate.id !== note.id))
        showToast({
          kind: 'info',
          text: tr('toast.deleted'),
          actionLabel: tr('toast.undo'),
          duration: 6000,
          onAction: () => {
            setNotes((previous) =>
              previous.some((candidate) => candidate.id === note.id) ? previous : [note].concat(previous),
            )
          },
        })
      }

      const copyNote = (note) => {
        copyText(note.text).then((ok) => {
          showToast({ kind: ok ? 'success' : 'error', text: ok ? tr('toast.copied') : tr('toast.copyFailed') })
        })
      }

      const exportNotes = () => {
        try {
          const payload = {
            app: 'dsh-note-wall',
            version: SCHEMA_VERSION,
            exportedAt: new Date().toISOString(),
            notes,
          }
          const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
          const url = URL.createObjectURL(blob)
          const date = new Date()
          const link = document.createElement('a')
          link.href = url
          link.download = 'note-wall-' + date.getFullYear() + pad2(date.getMonth() + 1) + pad2(date.getDate()) + '.json'
          document.body.appendChild(link)
          link.click()
          document.body.removeChild(link)
          window.setTimeout(() => URL.revokeObjectURL(url), 1000)
          showToast({ kind: 'success', text: tr('toast.exported') })
        } catch {
          showToast({ kind: 'error', text: tr('toast.importFailed') })
        }
      }

      const importNotes = (event) => {
        const input = event.target
        const file = input.files && input.files[0]
        input.value = ''
        if (!file) return
        const reader = new FileReader()
        reader.onload = () => {
          try {
            const parsed = JSON.parse(String(reader.result || ''))
            const incoming = normalizeNotes(parsed)
            if (incoming.length === 0) throw new Error('empty')
            setNotes((previous) => mergeNotes(previous, incoming))
            showToast({ kind: 'success', text: tr('toast.imported') })
          } catch {
            showToast({ kind: 'error', text: tr('toast.importFailed') })
          }
        }
        reader.onerror = () => showToast({ kind: 'error', text: tr('toast.importFailed') })
        reader.readAsText(file)
      }

      const header = h(
        'header',
        { className: 'dsh-nw-head' },
        h('span', { className: 'dsh-nw-mark' }, h(NoteGlyph, { size: 17 })),
        h('h1', { className: 'dsh-nw-title' }, tr('panel.title')),
        h('span', { className: 'dsh-nw-count', title: tr('count.label'), 'aria-label': tr('count.label') }, String(notes.length)),
        h('span', { className: 'dsh-nw-spacer' }),
        h(
          'button',
          {
            type: 'button',
            className: 'dsh-nw-toolbtn',
            onClick: exportNotes,
            title: tr('action.export'),
            'aria-label': tr('action.export'),
          },
          h(DownloadIcon, { size: 14 }),
          h('span', { className: 'dsh-nw-toolbtn-label' }, tr('action.export')),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'dsh-nw-toolbtn',
            onClick: () => fileRef.current && fileRef.current.click(),
            title: tr('action.import'),
            'aria-label': tr('action.import'),
          },
          h(UploadIcon, { size: 14 }),
          h('span', { className: 'dsh-nw-toolbtn-label' }, tr('action.import')),
        ),
        h('input', {
          ref: fileRef,
          type: 'file',
          className: 'dsh-nw-file',
          accept: 'application/json,.json',
          tabIndex: -1,
          'aria-hidden': 'true',
          onChange: importNotes,
        }),
      )

      const toolbar = h(
        'div',
        { className: 'dsh-nw-toolbar' },
        h(
          'label',
          { className: 'dsh-nw-search' },
          h(SearchIcon, { size: 14 }),
          h('input', {
            type: 'search',
            className: 'dsh-nw-searchinput',
            value: query,
            placeholder: tr('search.placeholder'),
            'aria-label': tr('search.placeholder'),
            onChange: (event) => setQuery(event.target.value),
            onKeyDown: (event) => {
              if (event.key === 'Escape' && query !== '') {
                event.preventDefault()
                setQuery('')
              }
            },
          }),
        ),
        h(
          'div',
          { className: 'dsh-nw-tabs', role: 'group', 'aria-label': tr('filter.label') },
          h(
            'button',
            {
              type: 'button',
              className: 'dsh-nw-tab',
              'data-on': tab === 'all' ? 'true' : 'false',
              'aria-pressed': tab === 'all',
              onClick: () => setTab('all'),
            },
            tr('filter.all'),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dsh-nw-tab',
              'data-on': tab === 'pinned' ? 'true' : 'false',
              'aria-pressed': tab === 'pinned',
              onClick: () => setTab('pinned'),
            },
            tr('filter.pinned'),
          ),
        ),
        h('span', { className: 'dsh-nw-spacer' }),
        notes.length > 0 && shown.length !== notes.length
          ? h(
              'span',
              { className: 'dsh-nw-result', title: tr('filter.result') },
              shown.length + ' / ' + notes.length,
            )
          : null,
      )

      const wall = shown.length
        ? h(
            'div',
            { className: 'dsh-nw-wall' },
            shown.map((note) =>
              h(NoteCard, {
                key: note.id,
                note,
                now,
                onUpdate: updateNote,
                onDelete: deleteNote,
                onCopy: copyNote,
                t: props.t,
              }),
            ),
          )
        : h(EmptyState, { mode: notes.length === 0 ? 'none' : 'search', t: props.t })

      return h(
        'section',
        { className: 'dsh-nw-root', role: 'region', 'aria-label': tr('panel.title') },
        header,
        h(
          'div',
          { className: 'dsh-nw-body', ref: bodyRef },
          h(
            'div',
            { className: 'dsh-nw-inner' },
            storageBroken ? h('div', { className: 'dsh-nw-banner', role: 'status' }, tr('banner.storage')) : null,
            h(Composer, { draft, onChange: setDraft, onSubmit: addNote, t: props.t }),
            toolbar,
            wall,
          ),
        ),
        toast
          ? h(
              'div',
              { className: 'dsh-nw-toast', 'data-kind': toast.kind || 'info', role: 'status', 'aria-live': 'polite' },
              h('span', { className: 'dsh-nw-toast-text' }, toast.text),
              toast.actionLabel
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: 'dsh-nw-toast-action',
                      onClick: () => {
                        if (typeof toast.onAction === 'function') toast.onAction()
                        dismissToast()
                      },
                    },
                    toast.actionLabel,
                  )
                : null,
            )
          : null,
      )
    }

    // ------------------------------------------------------------------
    // 样式注入
    // ------------------------------------------------------------------

    let styleElement = null

    function ensureStyle() {
      if (typeof document === 'undefined') return null
      if (styleElement && styleElement.isConnected) return styleElement
      const existing = document.getElementById(STYLE_ID)
      if (existing) {
        styleElement = existing
        return styleElement
      }
      const element = document.createElement('style')
      element.id = STYLE_ID
      element.textContent = CSS
      document.head.appendChild(element)
      styleElement = element
      return element
    }

    // ------------------------------------------------------------------
    // 插件入口
    // ------------------------------------------------------------------

    function apply(ctx) {
      ctx.effect(() => {
        const element = ensureStyle()
        return () => {
          if (element && element.isConnected) element.remove()
          if (styleElement === element) styleElement = null
        }
      }, 'note-wall: styles')

      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'note-wall: dictionaries')

      const tr = ctx.locale.bind(NS)

      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register(
          {
            name: 'sidebar.panellist',
            id: PANEL_ID,
            order: 20,
            locale: NS,
            label: () => tr('panel.title'),
          },
          NoteGlyph,
        ),
      )

      ctx.slots.inject('main', () =>
        ctx.slots.register(
          {
            name: 'main',
            key: PANEL_ID,
            locale: NS,
          },
          NoteWallPanel,
        ),
      )
    }

    return { name: 'dsh-note-wall', inject, apply }
  },
})
