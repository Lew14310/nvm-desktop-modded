<div align="center">
  <img src="https://github.com/1111mp/nvm-desktop/assets/31227919/67132758-8aa9-4b05-b987-18fdd5980936" alt="NVM Desktop" />

  <h1>NVM Desktop</h1>
  <p><strong>The right Node.js version for every project.</strong></p>
  <p>A desktop app and command-line companion for managing Node.js on macOS, Windows, and Linux.</p>

  <p>
    <a href="https://lew14310.github.io/nvm-desktop-modded/">Website</a> ·
    <a href="https://github.com/Lew14310/nvm-desktop-modded/releases">Download</a> ·
    <a href="#quick-start">Quick start</a> ·
    <a href="#command-line">CLI</a> ·
    <a href="https://github.com/Lew14310/nvm-desktop-modded/issues">Report an issue</a>
  </p>
  <p>English · <a href="./README.md">简体中文</a></p>
</div>

## One workspace, multiple Node.js versions

Work on a legacy service, a new application, and a collection of related repositories without making them share the same runtime. NVM Desktop lets you install versions, choose a global default, pin a version to a project, or manage several projects as a group.

Use **NVM Desktop** to browse and organize your environments. Use **`nvmd`** in your terminal for commands and scripts.

| Capability         | What it gives you                                                                                                                                              |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Version management | Browse releases, choose an architecture, install, and uninstall Node.js.                                                                                       |
| Project runtimes   | Assign a version to a project folder instead of changing the global default.                                                                                   |
| Project groups     | Keep related projects on a shared version and change it from one place.                                                                                        |
| GUI and CLI        | Manage versions visually or from the terminal.                                                                                                                 |
| Bookmarks          | Site icons cached locally, drag-to-reorder, pinnable as navigation entries.                                                                                    |
| Memos              | Multiple Markdown notes, auto-saved, ready when you are.                                                                                                       |
| Clipboard          | Everything you copy is recorded by day, 200 entries a day, star or turn into a memo.                                                                           |
| Idle game          | _孤刃·裂隙行者_ — auto-descend, gear with inheritable enhancement slots, talents, stars, dungeons and a camp that keeps running offline.                       |
| Appearance         | Light / dark / system modes, base palettes, accents, full themes, adjustable corners, and a video background with tunable opacity.                             |
| Snow effects       | Snow falling across the panel: adjustable density, dots / stars / flakes / custom text, solid, rainbow or gradient tones, and snow piling up on panel borders. |
| Configuration      | Customize mirrors, proxies, project defaults, and import/export options.                                                                                       |

## What this fork adds

> This repository is a fork of [1111mp/nvm-desktop](https://github.com/1111mp/nvm-desktop/blob/tauri/README.md) (the `tauri` branch). The interface was rebuilt from the ground up, and the app grew beyond Node.js into Git, JDK, a novel reader, and a full built-in idle game. Installation, the CLI and general usage are documented in the upstream README linked above.

### Already shipped

| Area             | What changed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Interface        | Glass main window over a looping video background (turn the video off and the panel goes fully transparent), card-based version / project / group lists, page and drawer motion, theme panel moved into a right drawer with language and light/dark switching, global shortcut, updater repointed to this repo's GitHub Releases.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Bookmarks        | Locally cached site icons, drag-to-reorder, pin to the navigation bar, browser-bookmark import, and grouping. Opened as the default page.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Memos            | Multiple Markdown notes with a list + view / edit split, auto-save, and file export; the view mode renders headings, tables and syntax highlighting as written, text stays selectable, and links open in your default browser.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Clipboard        | Text copied in any app is recorded per calendar day, today by default, with a date picker and a month calendar; every entry shows a second-precision time and can be starred, copied back, turned into a memo, deleted, or cleared with the whole day. 200 entries per day — the oldest unstarred one makes room, starred entries never get pushed out.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Video background | Bundled default clip plus an online wallpaper list downloaded on demand, or your own local video; the list is cached for a week and covers are stored as thumbnails, panel / card opacity and background blur are adjustable, and turning it off makes the window see-through.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Version catalog  | Cards grouped by major release with a drawer for the patch releases; the data source (`nodejs.org/dist/index.json`) is shown in the footer; refresh, install, uninstall and version switching still work as before.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Installed        | Card list with apply / uninstall on the card itself; uninstalling asks for confirmation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Projects         | Custom display name (the folder keeps its real name), alias and project name shown together, Chinese date format, open in WebStorm / VS Code, package manager detected from the lockfile, and a terminal button that can run any `package.json` script.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Groups           | Card-based groups with drag-to-reorder, creation and shared version switching.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Cloud projects   | Multiple Git accounts matched by host with a default fallback, GitHub / Gitee repository lists with one-click clone, workspace scanning, frontend / Java detection, removal to the recycle bin, and a browser link per repository.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Novels           | Import local `.txt` files or a whole folder, automatic chapter detection (GBK and UTF-8), per-chapter reading percentage, whole-book progress weighted by chapter length, auto-advance at the end of a chapter, and a resizable / collapsible shelf.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| JDK              | Oracle JDK and OpenJDK (Eclipse Temurin) side by side, major cards with a patch-release drawer, and **in-app downloads** with byte-level progress into `~/.nvmd/jdk`; installed / projects / groups tabs are next.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Idle game        | _孤刃·裂隙行者_: two classes (the second unlocks at Lv25, levels shared and stars separate), auto-descend capped at `6 + level`, eight randomised pixel scenes, six gear slots across five qualities, enhancement that lives on the slot and survives swapping, a 300-slot bag that replaces and melts on its own, six talent lines / 36 nodes, 100 star layers, four dungeons, eight camp buildings, chests / floor modifiers / expeditions / sweeps / milestones / dailies / achievements / a 60-entry codex; **three tactics** (never retreat / steady / hoard, deciding what happens when a floor is too hard), **auto-tidy** (lock by quality, melt weak pieces, keep N per slot), **an offline timeline with night letters** and up to ×2 for long absences — all rebalanced onto one curve, about 3,800 combat power at Lv60. |

### Roadmap

- **Full JDK management**: unpack and install, uninstall, switch the active JDK (`JAVA_HOME`), plus JDK projects and groups.
- **Account login and multi-device sync**: sync configuration, projects and groups across machines.
- **Git secrets stay local**: passwords / tokens live only in the OS credential store (Windows Credential Manager / macOS Keychain) — never in config files, never uploaded. Future sync will carry repository URLs and account hosts only, never credentials.

### Known limitations

- Novel progress lives in `~/.nvmd/novels.json`; it stores percentages only and never copies the source file.
- The JDK catalog comes from the Foojay Disco API, so the first load needs a network; offline it falls back to the last cache. Downloads rely on the system `curl` (bundled with Windows 10+ and macOS).
- The game save lives only in the local WebView's localStorage (`nvmd.riftwalker.save.v1`): no network, no leaderboard, no sync across machines. Saves from older versions migrate on first launch — the migration converts numbers only and never rolls back gear or stars.

## Screenshots

**Bookmarks — the default page, icons cached locally and pinnable**

<p align="center">
  <img src="./docs/images/fork/bookmarks.jpg" alt="Bookmarks — default page with cached icons and pinned navigation" width="80%" />
</p>

**Node.js: all versions / installed**

<p align="center">
  <img src="./docs/images/fork/versions.jpg" alt="All versions — card catalog grouped by major release" width="49%" />
  <img src="./docs/images/fork/installed.jpg" alt="Installed — local versions with one-click switching" width="49%" />
</p>

**Projects and groups**

<p align="center">
  <img src="./docs/images/fork/projects.jpg" alt="Projects — custom names, editors and terminal" width="49%" />
  <img src="./docs/images/fork/groups.jpg" alt="Groups — card-based groups" width="49%" />
</p>

**Cloud projects and memos**

<p align="center">
  <img src="./docs/images/fork/cloud-projects.jpg" alt="Cloud projects — remote repositories with one-click clone" width="49%" />
  <img src="./docs/images/fork/memos.jpg" alt="Memos — view mode renders Markdown as written: headings, tables and syntax highlighting" width="49%" />
</p>

**Clipboard**

<p align="center">
  <img src="./docs/images/fork/clipboard.jpg" alt="Clipboard — filed by day, starred entries pinned, any entry turned into a memo" width="80%" />
</p>

**Novels**

<p align="center">
  <img src="./docs/images/fork/novels.jpg" alt="Novels — local shelf with reading progress" width="80%" />
</p>

**Idle game — _孤刃·裂隙行者_**

<p align="center">
  <img src="./docs/images/fork/game-battle.jpg" alt="Game — auto-descend through eight randomised pixel scenes" width="49%" />
  <img src="./docs/images/fork/game-idle.jpg" alt="Idle — tactics, auto-tidy, chests, floor modifiers, sweeps and expeditions" width="49%" />
</p>

<p align="center">
  <img src="./docs/images/fork/game-gear.jpg" alt="Gear — enhancement lives on the slot and survives swapping" width="49%" />
  <img src="./docs/images/fork/game-talent.jpg" alt="Talents — six lines, with a capstone that changes how the class plays" width="49%" />
</p>

## Quick start

### 1. Install the desktop app

Download the package for your operating system and architecture from [GitHub Releases](https://github.com/Lew14310/nvm-desktop-modded/releases), install it, and launch NVM Desktop. The first-launch guide walks you through shell setup and your first runtime.

### 2. Connect your terminal

**macOS and Linux** — add the following to your shell startup file, such as `~/.zshrc` for Zsh or `~/.bashrc` for Bash:

```shell
export NVMD_DIR="$HOME/.nvmd"
export PATH="$NVMD_DIR/bin:$PATH"
```

Open a new terminal after saving the file.

**Windows** — check that the following directory is in your user `PATH`, then open a new terminal:

```text
%USERPROFILE%\.nvmd\bin
```

Confirm that the command-line tool is available:

```shell
nvmd --version
```

### 3. Install and select Node.js

Open **Versions**, choose a release and architecture, and install it. In **Installed**, apply an installed version as the global default.

You can also use the terminal. These commands use an example version; replace it with the version you need:

```shell
nvmd install 20.18.0
nvmd use 20.18.0
node --version
npm --version
```

## Your everyday workflow

### Find and manage runtimes

Use **Versions** to browse and filter available releases. Use **Installed** to see local runtimes, switch your global default, and remove versions you no longer need. Installation reports download and extraction status in the app.

### Give each project its own version

1. Open **Projects** and add a project folder.
2. Choose an installed Node.js version for that project.
3. Open a terminal in the project directory and run `node --version`.

The app stores the project's version in a version file. The default filename is `.nvmdrc`; you can change it in **Settings**, for example to `.nvmrc` or `.node-version`. The configured version file in the current directory takes priority over the global default.

To set a project version from its directory:

```shell
nvmd use 20.18.0 --project
```

### Keep related projects together

Create a group in **Groups**, choose its Node.js version, and select the projects it should manage. Changing the group's version updates its associated projects. Each project belongs to at most one group.

Project folders must exist and be writable so the app can update their version files.

## Command line

The bundled **`nvmd`** tool supports terminal workflows alongside the desktop app.

| Task                              | Command                               |
| --------------------------------- | ------------------------------------- |
| Install a version                 | `nvmd install 20.18.0`                |
| List installed versions           | `nvmd list`                           |
| Set the global default            | `nvmd use 20.18.0`                    |
| Set the current project's version | `nvmd use 20.18.0 --project`          |
| Show the current version          | `nvmd current`                        |
| Uninstall a version               | `nvmd uninstall 20.18.0`              |
| Locate an executable              | `nvmd which node` or `nvmd which npm` |
| Show command help                 | `nvmd --help`                         |

After changing versions in the terminal, refresh the relevant page in the app to update its displayed information. The CLI is maintained in [nvmd-command](https://github.com/1111mp/nvmd-command).

## Make it yours

The controls at the bottom of the sidebar open theme, Tip, configuration, settings, and app updates.

**Theme.** The theme drawer on the right switches language and light / dark / system mode, lets you use a Base Color on its own or pick a Full Theme, and adjusts the corner radius. The same panel holds the **video background**: toggle it on or off, drag panel opacity, card opacity, and background blur, pick a wallpaper from the online list (downloaded on demand), or choose a local video file. The reset button restores the default look.

**Settings.** Configure window size, the global shortcut (default `Alt+Space`; a shortcut-triggered panel lands horizontally centered and slightly below the middle of the screen, while the tray icon still opens it at the bottom-right), window-close behavior, the editor command, project version filename, installation directory, download mirrors, and proxy access.

**Configuration.** Export your settings, appearance, and project/group configuration, or import a saved configuration. Project import can optionally synchronize version files. Configuration export is not a backup of installed Node.js runtimes or project source files.

**Help and updates.** Open Tip for usage notes and copyable commands. The updater provides release notes, download progress, and installation/restart actions.

## Common questions

<details>
<summary>Why is nvmd missing, or why does node still use another installation?</summary>

Open a new terminal after changing `PATH`. Check that the NVM Desktop `bin` directory is on `PATH` and comes before other Node.js installations. After selecting a runtime, compare `nvmd which node` with `which node` on macOS/Linux or `where.exe node` on Windows.

</details>

<details>
<summary>Why does a project use a different version from the global default?</summary>

The configured version file in the current project directory takes priority over the global default. Check the project's assigned version, group membership, and version filename in Settings.

</details>

<details>
<summary>Are globally installed npm packages shared between versions?</summary>

By default, global npm packages are isolated per Node.js version. Install the tools you need for each runtime. If you deliberately want a shared location, configure npm with `npm config set prefix "/path/to/shared-global"` and make sure that location is on your `PATH`.

</details>

<details>
<summary>What should I check when downloads or project updates fail?</summary>

For downloads, check your network, mirror, and proxy settings. For project updates, check that the folder still exists and that you can write its configured version file. If the issue persists, [open an issue](https://github.com/Lew14310/nvm-desktop-modded/issues) with your app version, operating system, steps to reproduce, and error message.

</details>

## Data and configuration

The default data directory is `~/.nvmd` on macOS/Linux and `%USERPROFILE%\.nvmd` on Windows. The desktop app also supports overriding its data directory with `NVMD_HOME`; the runtime installation directory can be changed in Settings.

| Location        | Contents                                                       |
| --------------- | -------------------------------------------------------------- |
| `bin/`          | Command-line tool and executable shims.                        |
| `versions/`     | Installed Node.js runtimes in the default installation layout. |
| `default`       | Global default version.                                        |
| `projects.json` | Project version assignments.                                   |
| `groups.json`   | Project groups.                                                |
| `setting.json`  | App settings.                                                  |

## Development and contributions

The desktop app uses **Tauri, Rust, React, TypeScript, Tailwind CSS, and Base UI**. To work locally, install Rust and your platform's Tauri build dependencies, use the Node.js version in [`.node-version`](./.node-version), and use the pnpm version declared in [`package.json`](./package.json).

```shell
pnpm install
pnpm check
pnpm dev
```

`pnpm check` prepares the bundled command-line resources. It also generates `runtime-manifest.json`; startup compares its bundle ID with the local `runtime-state.json` and synchronizes missing or outdated runtime files without hashing binaries. Use `pnpm check --force` to refresh cached resources. `pnpm dev` launches the desktop development app. For frontend-only work, use `pnpm ui:dev`; native Tauri operations require the desktop app.

<p align="center">
  <img src="./docs/images/fork/dev-setup.jpg" alt="Local development — the desktop app running under Tauri dev" width="80%" />
</p>

Before submitting a pull request:

```shell
pnpm type-check
pnpm oxlint
pnpm format:check
node --test tests/*.test.mjs
pnpm ui:build
```

Build a desktop package with `pnpm build`. Bundles are written to `src-tauri/target/release/bundle`.

Bug reports and focused pull requests are welcome. For interface changes, include screenshots and describe the operating systems and theme modes you verified.

## License

[MIT](./LICENSE)
