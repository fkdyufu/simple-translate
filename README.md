# TranslatePlug

极简、干净、专为 **OpenAI 兼容大模型** 与 **特殊排版网站深度优化** 设计的开源双语网页翻译浏览器扩展（Manifest V3，基于 WXT + TypeScript）。

## 设计理念

- **极简零杂乱**：不做划词弹窗、不弹冗长悬浮子菜单、不内置几十个冗余接口。内置克制的 **右侧贴边微胶囊**（平时仅露 `10px` 半透明微标，纯中文页自动隐藏、外文与混排页自动浮现，鼠标单击 1 下即开关翻译，支持上下拖拽与单站隐藏），同时保留 `Alt+A` 快捷键与指定域名自动翻译。
- **大模型原生流式微批处理**：`IntersectionObserver` 视口按需懒加载 + `80ms` 微批聚合 + `[[N]]` 编号流式协议，大模型刚生成第一段即实时浮现，自带 `<think>` 过滤、LRU 内存缓存与漏段兜底重试。
- **双层特殊网站适配体系**：
  1. **第一层（UI 零代码规则）**：在设置页按域名/通配符/正则配置目标选择器、排除选择器、`<br>` 段落切分（`splitBr`）、挂载模式（`append` / `after`）、站点领域提示以及**临时排版修复 CSS（`extraCss`）**，支持 JSON 导入导出。
  2. **第二层（代码级 `SiteAdapter`）**：在 `src/adapters/` 新增独立 TypeScript 文件，可完全接管复杂网站（Shadow DOM、虚拟列表、混排表格等）的 DOM 提取与挂载逻辑。内置 Hacker News、GitHub、Reddit 三个实战适配器。
- **无损 DOM 渲染（支持双语对照 & 仅显示译文）**：绝不删改宿主页面文本节点，支持 `Alt+S` / 右键微胶囊 0ms 瞬时切换「双语对照 / 仅显示译文」，关闭翻译 100% 清理注入节点与临时样式。
- **YouTube 视频智能字幕（按需独立模块）**：仅在 `youtube.com` 加载，在播放器右下角控制栏（`CC` 按钮旁）提供原生风格「译」按钮（新视频默认关闭省 Token，左键开关、右键秒切双语/单语）；自动合并碎词时间轴、优先采用官方人工中文字幕（零消耗），无官方中字时按 90～120 秒滑动时间窗口提前流式预翻，零延迟同步且原生兼容全屏。

---

## 快速开始

### 1. 安装依赖与构建

```bash
npm install
npm run build
```

构建完成后，扩展产物位于 `.output/chrome-mv3/`（如需 Firefox 构建可运行 `npm run build:firefox`）。

### 2. 加载到 Chrome / Edge

1. 打开 `chrome://extensions/`（或 Edge 的 `edge://extensions/`）。
2. 打开右上角 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择本项目下的 `.output/chrome-mv3` 目录。
4. 点击扩展图标进入 **设置 -> 模型接口**，填入你的 OpenAI 兼容接口（如 DeepSeek、OpenAI、Gemini 兼容端点、OpenRouter 或本地 Ollama）并点击 **测试连接**。

### 3. 日常使用

- 按 `Alt + A`（可在 `chrome://extensions/shortcuts` 自定义）一键开启/关闭当前网页双语翻译。
- 遇到排版不佳的特殊网站：点击扩展图标 → 点击右下角 **「为此站点定制规则 →」** 即可直接为该域名配置选择器、`splitBr` 或修复截断的 `extraCss`。

---

## 如何为极端排版网站编写代码级适配器

在 `src/adapters/` 下新建一个 `.ts` 文件（可参考 [hacker-news.ts](./src/adapters/hacker-news.ts)），实现 `SiteAdapter` 接口并注册到 `src/adapters/index.ts` 的 `BUILTIN_ADAPTERS` 数组中：

```ts
import type { SiteAdapter } from '@/core/types';

export const mySiteAdapter: SiteAdapter = {
  id: 'my-special-site',
  name: 'My Special Site',
  description: '针对特殊双栏布局与截断标题的深度优化',
  matchHint: 'docs.example.com',
  matches: (url) => url.hostname === 'docs.example.com',
  rule: {
    selectors: ['.doc-content', 'h1.title'],
    excludeSelectors: ['.sidebar', 'pre', 'code'],
    splitBr: false,
    insertMode: 'after',
    extraCss: `
      h1.title { -webkit-line-clamp: unset !important; max-height: none !important; }
    `,
    contextHint: '技术文档语境，保留 API 与命令原样。',
  },
  // 如需完全接管 DOM 抓取或译文挂载，可按需实现：
  // extractUnits(root, doc, rule) { ... }
  // mountTranslation(unit, el) { ... }
};
```

---

## 开发命令

| 命令 | 说明 |
| :--- | :--- |
| `npm run dev` | 启动 WXT 热更新开发模式（自动打开带扩展的浏览器窗口） |
| `npm run build` | 打包 Chrome/Edge MV3 生产构建到 `.output/chrome-mv3` |
| `npm run build:firefox` | 打包 Firefox 版本到 `.output/firefox-mv2` |
| `npm run typecheck` | 运行 TypeScript 严格类型检查 |
| `npm test` | 运行 Vitest 核心引擎与 DOM 单元测试 |
