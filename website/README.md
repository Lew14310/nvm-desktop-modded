# NVM Desktop 官网

项目主页，独立的 Vite + React 单页站点。跟桌面端是两个工程：这里不依赖 Tauri，也不用仓库根目录的 pnpm 工作区。

## 开发

```bash
cd website
npm install
npm run dev      # http://localhost:5173
npm run build    # 产物在 website/dist
```

## 结构

| 路径             | 作用                                                               |
| ---------------- | ------------------------------------------------------------------ |
| `src/content.js` | 全部文案（中英两份）、版本号、下载与仓库地址。改文案只动这一个文件 |
| `src/App.jsx`    | 页面结构：首屏、功能、截图切换、更新日志、下载、页脚               |
| `src/icons.jsx`  | 站点用的描边图标，手写路径，没有引入图标库                         |
| `src/styles.css` | 主题变量与样式，默认暗色，`data-theme="light"` 切浅色              |
| `public/shots`   | 截图素材，`shots/bookmarks.jpg` 等来自桌面端的真实界面             |

## 发布前要改的地方

- `src/content.js` 里的 `VERSION`、首屏下载按钮、更新日志的前几条
- 换截图时保持 16:10 左右的比例，宽度别低于 1440px，页面里按 800px 显示，再大就会糊

站点是纯静态产物，`website/dist` 可以直接丢到任意静态托管或 GitHub Pages。
