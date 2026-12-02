import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  publicDir: 'public',
  manifest: {
    name: 'TranslatePlug',
    short_name: 'TranslatePlug',
    description: '极简双语网页翻译 — 支持 OpenAI 兼容大模型与双层特殊网站排版适配',
    permissions: ['storage', 'activeTab', 'declarativeNetRequest'],
    host_permissions: ['<all_urls>'],
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    action: {
      default_title: 'TranslatePlug (Alt+A 切换翻译)',
      default_icon: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
      },
    },
    commands: {
      'toggle-translate': {
        suggested_key: {
          default: 'Alt+A',
          mac: 'Alt+A',
        },
        description: '切换当前网页翻译开关',
      },
      'toggle-display-mode': {
        suggested_key: {
          default: 'Alt+S',
          mac: 'Alt+S',
        },
        description: '切换「双语对照 / 仅显示译文」模式',
      },
    },
  },
  vite: () => ({
    esbuild: {
      jsx: 'automatic',
      jsxImportSource: 'preact',
    },
  }),
});
