# New Tab Redirect 浏览器首页扩展

把 NVM Desktop 的页面设为 Chrome 新标签页。扩展来自本机已安装的
`hcgnaibeefpfacibeljajkgmdnogiaci`（New Tab Redirect v1.0），只保留运行必需文件。

## 安装（解压后加载）

1. 解压 `new-tab-redirect.zip` 到任意目录，进入后能直接看到 `manifest.json`。
2. Chrome 地址栏打开 `chrome://extensions/`，打开右上角「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择解压出的 `new-tab-redirect` 文件夹。
4. 点该扩展的「详情」→「扩展程序选项」。
5. 把 NVM Desktop 设置页「浏览器首页」里复制的当前浏览器首页地址（如
   `http://localhost:1420/`）粘贴到 `Redirect URL`，点击 `Save`，看到
   `Settings saved successfully!` 即保存成功。
6. 新建标签页会自动跳转到该地址（需保持 NVM Desktop 运行；开发时是 `pnpm dev`）。

## 从哪里下载

- 应用内：设置 →「浏览器首页」→「下载扩展压缩包」（打包版直接保存到系统下载目录）。
- 官网：下载区「浏览器首页扩展」直接下载。
- 仓库：`public/extensions/new-tab-redirect.zip`（随前端资源一起打包进安装包）。

## 说明

- 保留原 `manifest.json` 的 `key`，扩展 ID 仍是
  `hcgnaibeefpfacibeljajkgmdnogiaci`，选项页地址不变：
  `chrome-extension://hcgnaibeefpfacibeljajkgmdnogiaci/options.html`
- 未打包 `.crx`：Windows 版 Chrome 默认禁止安装非应用商店来源的 `.crx`，
  开发者模式「加载已解压的扩展程序」最稳。
- 若不想装本地包，也可以直接在 Chrome 应用商店搜索安装同名扩展
  「New Tab Redirect」，配置方式相同。
