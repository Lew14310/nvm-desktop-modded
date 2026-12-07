/**
 * tauri-action writes a platform-specific latest.json when includeUpdaterJson
 * is enabled. With parallel Windows/macOS/Linux jobs that would race and only
 * the last platform would be updatable.
 *
 * This script reads every .sig asset on the release, pairs it with the bundle
 * it signs, and writes one latest.json covering all built platforms.
 */
import { writeFileSync } from 'node:fs';

const tag = process.env.RELEASE_TAG;
const repo = process.env.GITHUB_REPOSITORY;
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;

if (!tag || !repo || !token) {
  throw new Error(
    'RELEASE_TAG, GITHUB_REPOSITORY and GITHUB_TOKEN are required',
  );
}

const headers = {
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'User-Agent': 'nvm-desktop-updater',
};

function platformKeys(name) {
  const keys = [];
  if (/x64-setup\.exe\.sig$/i.test(name))
    keys.push('windows-x86_64', 'windows-x86_64-nsis');
  if (/arm64-setup\.exe\.sig$/i.test(name))
    keys.push('windows-aarch64', 'windows-aarch64-nsis');
  if (/aarch64\.app\.tar\.gz\.sig$/i.test(name))
    keys.push('darwin-aarch64', 'darwin-aarch64-app');
  else if (/x64\.app\.tar\.gz\.sig$/i.test(name))
    keys.push('darwin-x86_64', 'darwin-x86_64-app');
  if (/amd64\.deb\.sig$/i.test(name))
    keys.push('linux-x86_64', 'linux-x86_64-deb');
  if (/arm64\.deb\.sig$/i.test(name))
    keys.push('linux-aarch64', 'linux-aarch64-deb');
  return keys;
}

const releaseResponse = await fetch(
  `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`,
  { headers },
);
if (!releaseResponse.ok) {
  throw new Error(
    `Cannot read release ${tag}: ${releaseResponse.status} ${await releaseResponse.text()}`,
  );
}
const release = await releaseResponse.json();

let manifest = {};
const existing = release.assets.find((asset) => asset.name === 'latest.json');
if (existing) {
  const response = await fetch(existing.browser_download_url, { headers });
  if (response.ok) manifest = await response.json();
}

const platforms = { ...(manifest.platforms || {}) };
// Drop empty placeholders from an older manifest; only complete entries are
// usable by the updater plugin.
for (const [key, entry] of Object.entries(platforms)) {
  if (!entry?.url || !entry?.signature) delete platforms[key];
}

for (const sig of release.assets.filter((asset) =>
  asset.name.endsWith('.sig'),
)) {
  const keys = platformKeys(sig.name);
  if (!keys.length) continue;
  const bundleName = sig.name.slice(0, -4);
  const bundle = release.assets.find((asset) => asset.name === bundleName);
  if (!bundle) {
    console.warn(`No bundle found for signature ${sig.name}`);
    continue;
  }
  const response = await fetch(sig.browser_download_url, { headers });
  if (!response.ok) {
    console.warn(`Cannot read signature ${sig.name}: ${response.status}`);
    continue;
  }
  const signature = (await response.text()).trim();
  for (const key of keys) {
    platforms[key] = { signature, url: bundle.browser_download_url };
  }
}

if (!Object.keys(platforms).length) {
  throw new Error('No signed updater artifacts found on the release');
}

const result = {
  version: manifest.version || tag.replace(/^v/, ''),
  notes: manifest.notes || release.body || '',
  pub_date: manifest.pub_date || new Date().toISOString(),
  platforms,
};

writeFileSync('latest.json', JSON.stringify(result, null, 2));
console.log(
  `latest.json written for ${Object.keys(platforms).length} platform keys`,
);
