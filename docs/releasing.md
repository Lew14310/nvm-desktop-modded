# 发布与自动更新

客户端更新走 Tauri 官方 updater：程序启动时读取
`https://github.com/Lew14310/nvm-desktop/releases/latest/download/latest.json`，
对比版本后下载带签名的安装包并安装。

发布由 `.github/workflows/release.yml` 完成：推送 `v*.*.*` tag → GitHub Actions 并行构建
Windows NSIS、macOS DMG（Apple Silicon + Intel）和 Linux DEB → 上传到对应 Release →
最后单独一步汇总所有平台的签名，生成同一个 `latest.json`。

## 一次性配置

### 1. 签名密钥

更新包必须用与 `tauri.conf.json` 里 `plugins.updater.pubkey` 配对的私钥签名，否则客户端会拒绝安装。

密钥已在本地生成（**不要提交到仓库**）：

- 私钥：`~/.nvmd-keys/nvmd.key`
- 公钥：`~/.nvmd-keys/nvmd.key.pub`，已写入 `src-tauri/tauri.conf.json`、`webview2.x64.json`、`webview2.arm64.json`

在 GitHub 仓库 → Settings → Secrets and variables → Actions 新建：

| Secret                               | 值                                                |
| ------------------------------------ | ------------------------------------------------- |
| `TAURI_SIGNING_PRIVATE_KEY`          | `~/.nvmd-keys/nvmd.key` 的文件内容（单行 base64） |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | 生成时未设密码则留空或不建                        |

> 私钥丢失后已发布的旧版本将无法再收到更新，只能让用户手动重装。建议把
> `nvmd.key` 备份到密码管理器。

### 2. Actions 写权限

Settings → Actions → General → Workflow permissions 选择 **Read and write permissions**，
否则 `GITHUB_TOKEN` 无法创建 Release。

### 3. 发布仓库

workflow 用 `${{ github.repository }}` 自动适配，推到哪个仓库就跑哪个仓库。

客户端按顺序尝试两个清单地址：

1. `Lew14310/nvm-desktop`
2. `Lew14310/nvm-desktop-modded`

哪个仓库先发出 Release，客户端就用哪个；另一个 404 会被自动跳过。两处都配置在
`src-tauri/tauri.conf.json`、`webview2.x64.json`、`webview2.arm64.json` 的
`plugins.updater.endpoints` 里，增删仓库时同步这三处即可。

## 每次发版

1. 同步版本号（四处必须一致，否则安装包与更新清单的版本会对不上）：

   - `package.json`
   - `src-tauri/tauri.conf.json`
   - `src-tauri/Cargo.toml`
   - `src-tauri/Cargo.lock`（构建时会自动同步）

2. 提交并推送：

   ```sh
   git add -A
   git commit -m "chore: release v4.5.3"
   git push
   ```

3. 打 tag 并推送（tag 必须等于 `v` + `package.json` 版本）：

   ```sh
   git tag v4.5.3
   git push origin v4.5.3
   ```

4. 打开 Actions → `Release`，等待全部构建完成。Release 里应包含：

   - `NVM Desktop_4.5.3_x64-setup.exe` + `.sig`（Windows x64）
   - `NVM Desktop_4.5.3_aarch64.app.tar.gz` + `.sig`（macOS Apple Silicon，供自动更新）
   - `NVM Desktop_4.5.3_x64.app.tar.gz` + `.sig`（macOS Intel，供自动更新）
   - `NVM Desktop_4.5.3_amd64.deb` + `.sig`（Linux x86_64）
   - `latest.json`（由 `publish-updater-json` job 汇总生成）

5. 已安装旧版本的客户端下次启动会提示有新版本；也可以打开设置 → 版本与更新手动检查。

## 本地验证

```sh
# 查看当前发布给客户端的清单
curl -L https://github.com/Lew14310/nvm-desktop/releases/latest/download/latest.json
```

清单里的 `version` 应等于刚发布的版本；至少应同时存在
`platforms.windows-x86_64`、`platforms.darwin-aarch64`、`platforms.darwin-x86_64`、
`platforms.linux-x86_64` 四类条目。macOS 自动更新使用 `.app.tar.gz`，DMG 仅用于手动安装。

本地打包（需要签名密钥才会生成 updater 产物）：

```sh
TAURI_SIGNING_PRIVATE_KEY="$HOME/.nvmd-keys/nvmd.key" pnpm tauri build --bundles nsis
```

## 常见问题

- **客户端提示「更新失败」**：`pubkey` 与私钥不配对，或 Release 里的 `.sig` 不是这次构建生成的。
- **检查更新没有反应**：Release 仍是 draft、`latest.json` 未上传，或当前网络访问不了 GitHub。
- **开发模式（`pnpm dev`）不检查更新**：updater 在 dev 进程里不会安装更新，请用打包版本验证。
- **macOS 更新后没有反应**：自动更新使用 `.app.tar.gz`，不是 DMG；确认 Release 里同时存在
  `.app.tar.gz` 和对应 `.sig`，并且 `latest.json` 里有对应 `darwin-*` 条目。
- **Linux ARM 没有安装包**：当前 workflow 只产出 x86_64 DEB；ARM 设备需手动扩展矩阵并自行准备
  对应系统依赖和 nvmd 运行时。
- **更新清单只覆盖部分平台**：检查 `publish-updater-json` job 是否成功，且 `.sig` 文件已上传到
  Release；各平台 job 的 `includeUpdaterJson` 必须为 `false`，否则并行写入会互相覆盖。
