import { readFile, writeFile } from 'node:fs/promises';
import { releaseChannel } from './release-channel.mjs';

const channel = releaseChannel(process.env.GITHUB_REF_NAME);
// Legacy dual-channel layout. The current release workflow publishes a single
// `latest.json` per GitHub release; running this script re-points the configs
// back to the per-channel `update.json` assets.
for (const name of [
  'tauri.conf.json',
  'webview2.x64.json',
  'webview2.arm64.json',
]) {
  const path = `src-tauri/${name}`;
  const config = JSON.parse(await readFile(path, 'utf8'));
  const filename = name.startsWith('webview2.')
    ? 'update-fixed-webview2.json'
    : 'update.json';
  config.plugins.updater.endpoints = [
    `https://github.com/Lew14310/nvm-desktop/releases/download/${channel}/${filename}`,
  ];
  await writeFile(path, `${JSON.stringify(config, null, 2)}\n`);
}
console.log(`Configured updater channel: ${channel}`);
