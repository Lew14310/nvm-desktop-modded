/**
 * 生成「Bergamot 本地神经翻译引擎」模型压缩包（.zip）：
 *   - 英 → 中：Mozilla Bergamot base-memory 量化模型（Firefox 中文翻译同款）
 *   - 中 → 英：Mozilla Bergamot tiny 量化模型（官方唯一提供的中文 tiny 档）
 *
 * 模型来源：Mozilla Firefox Translations（MPL-2.0）
 *   https://github.com/mozilla/firefox-translations-models
 *   https://github.com/mozilla/translations
 *
 * 产物是独立压缩包（约 62MB），不进入安装包；用户在「设置 → 翻译」导入后自动解压。
 * 引擎（wasm / worker）随应用内置，不在此包内。
 *
 * 用法：
 *   node scripts/build-bergamot-pack.mjs
 *   node scripts/build-bergamot-pack.mjs --out dict-packs/bergamot-zh-en-v1.zip
 *
 * 首次运行会自动从 Mozilla 下载模型到 .cache-dict/bergamot/（已 gitignore）。
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, gunzipSync, zstdDecompressSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, '..');
const cacheRoot = resolve(projectRoot, '.cache-dict/bergamot');
const argValue = (name, fallback) => {
  const index = process.argv.indexOf(name);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return fallback;
};
const outPath = resolve(
  argValue('--out', resolve(projectRoot, 'dict-packs/bergamot-zh-en-v1.zip')),
);

const REMOTE_SETTINGS_URL =
  'https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/translations-models-v2/records';
const ATTACHMENT_CDN =
  'https://firefox-settings-attachments.cdn.mozilla.net/';
const REGISTRY_URL =
  'https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/db/models.json';

const SOURCES = {
  enzh: {
    architecture: 'base-memory',
    cacheDir: resolve(cacheRoot, 'models/enzh'),
    manifest: {
      model: 'enzh/model.enzh.intgemm.alphas.bin',
      lex: 'enzh/lex.50.50.enzh.s2t.bin',
      srcvocab: 'enzh/srcvocab.enzh.spm',
      trgvocab: 'enzh/trgvocab.enzh.spm',
    },
    records: {
      model: { fileType: 'model', compressed: '.zst' },
      lex: { fileType: 'lex', compressed: '.zst' },
      srcvocab: { fileType: 'srcvocab', compressed: '.zst' },
      trgvocab: { fileType: 'trgvocab', compressed: '.zst' },
    },
  },
  zhen: {
    architecture: 'tiny',
    cacheDir: resolve(cacheRoot, 'tiny/zhen'),
    manifest: {
      model: 'zhen/model.zhen.intgemm.alphas.bin',
      lex: 'zhen/lex.50.50.zhen.s2t.bin',
      vocab: 'zhen/vocab.zhen.spm',
    },
    records: {
      model: { registryKey: 'model', compressed: '.gz' },
      lex: { registryKey: 'lexicalShortlist', compressed: '.gz' },
      vocab: { registryKey: 'vocab', compressed: '.gz' },
    },
  },
};

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`GET ${url} -> ${response.status}`);
  return response.json();
}

async function download(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`GET ${url} -> ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

function decompress(rawPath, buffer) {
  if (rawPath.endsWith('.zst')) return zstdDecompressSync(buffer);
  if (rawPath.endsWith('.gz')) return gunzipSync(buffer);
  return buffer;
}

async function resolveUrls(direction, spec) {
  const urls = {};
  if (direction === 'enzh') {
    const { data } = await fetchJson(REMOTE_SETTINGS_URL);
    const records = data.filter(
      (item) =>
        item.sourceLanguage === 'en' &&
        item.targetLanguage === 'zh-Hans' &&
        item.architecture === spec.architecture,
    );
    for (const [part, record] of Object.entries(spec.records)) {
      const matched = records.find((item) => item.fileType === record.fileType);
      if (!matched) {
        throw new Error(`未找到 en→zh-Hans ${spec.architecture} ${record.fileType}`);
      }
      urls[part] = `${ATTACHMENT_CDN}${matched.attachment.location}`;
    }
    return urls;
  }

  const registry = await fetchJson(REGISTRY_URL);
  const tiny = (registry.models['zh-en'] ?? []).find(
    (item) => item.architecture === 'tiny',
  );
  if (!tiny) throw new Error('未找到 zh→en 的 tiny 模型登记信息');
  for (const [part, record] of Object.entries(spec.records)) {
    const path = tiny.files?.[record.registryKey]?.path;
    if (!path) throw new Error(`未找到 zh→en tiny 的 ${record.registryKey}`);
    urls[part] = `${registry.baseUrl}/${path}`;
  }
  return urls;
}

async function ensureDirection(direction, spec) {
  mkdirSync(spec.cacheDir, { recursive: true });
  let urls = null;
  for (const [part, record] of Object.entries(spec.records)) {
    const name = spec.manifest[part].split('/').pop();
    const target = join(spec.cacheDir, name);
    if (existsSync(target)) continue;
    urls ??= await resolveUrls(direction, spec);
    console.log(`下载 ${direction}/${name} ← ${urls[part]}`);
    const unpacked = decompress(record.compressed, await download(urls[part]));
    writeFileSync(target, unpacked);
    console.log(`  解压 ${name}：${unpacked.length} 字节`);
  }
}

// 轻量 CRC32（ZIP 必需）
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const time =
    (date.getHours() << 11) |
    (date.getMinutes() << 5) |
    Math.floor(date.getSeconds() / 2);
  const day =
    ((date.getFullYear() - 1980) << 9) |
    ((date.getMonth() + 1) << 5) |
    date.getDate();
  return { time, day };
}

/** 生成标准 ZIP（deflate / store，UTF-8 文件名，无 zip64；产物远小于 4GB） */
function buildZip(entries) {
  const now = new Date();
  const { time, day } = dosDateTime(now);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBytes = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const deflated = deflateRawSync(data, { level: 6 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const method = useDeflate ? 8 : 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBytes, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x031e, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBytes);

    offset += local.length + nameBytes.length + body.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

async function main() {
  for (const [direction, spec] of Object.entries(SOURCES)) {
    await ensureDirection(direction, spec);
  }

  const entries = [];
  const directions = {};
  for (const [direction, spec] of Object.entries(SOURCES)) {
    directions[direction] = spec.manifest;
    for (const [part, zipName] of Object.entries(spec.manifest)) {
      const record = spec.records[part];
      void record;
      const abs = join(spec.cacheDir, zipName.split('/').pop());
      if (!existsSync(abs)) throw new Error(`缺少模型文件：${abs}`);
      entries.push({ name: zipName, data: readFileSync(abs) });
    }
  }

  const manifest = {
    v: 1,
    kind: 'bergamot-models',
    version: 'mozilla-zh-en-v1',
    builtAt: new Date().toISOString(),
    engine: 'bergamot',
    directions,
  };
  entries.unshift({
    name: 'bergamot-models.json',
    data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'),
  });

  const zip = buildZip(entries);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, zip);
  const rawTotal = entries.reduce((sum, entry) => sum + entry.data.length, 0);
  console.log(
    `已生成 ${outPath}：${(zip.length / 1048576).toFixed(1)} MB（原始 ${(rawTotal / 1048576).toFixed(1)} MB，${entries.length} 个文件）`,
  );
  console.log(
    `校验：EOCD=0x${zip.readUInt32LE(zip.length - 22).toString(16)} entries=${zip.readUInt16LE(zip.length - 12)}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
