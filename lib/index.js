/**
 * 便签墙 · Host 半侧。
 *
 * 这个包只贡献浏览器界面：左侧栏图标与主面板都由 `exports["./client"]`
 * 里的 `client.js` 提供。Host 侧保留一个空的 apply，让 Loader 有一条可寻址
 * 的插件行，浏览器半侧才能随条目一起被 client-modules 扫描并加载。
 *
 * @param {import('@deepseek-ai/cordis').Context} _ctx
 */
export function apply(_ctx) {}

export const name = 'dsh-note-wall'
