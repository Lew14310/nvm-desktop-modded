#!/usr/bin/env node
/**
 * 生成「完整双解离线词库」压缩包（.json.gz）：
 *   中 → 英：ECDICT 全量中文释义反查词条（叠加内置词典与编程术语，优先展示）
 *   英 → 中：ECDICT 全量英文单词 / 短语 / 例句词条
 *
 * 数据来源：ECDICT（MIT，https://github.com/skywind3000/ECDICT）
 *
 * 用法：
 *   node scripts/build-zh-en-dict-full.mjs --csv /path/to/ecdict.csv
 *   node scripts/build-zh-en-dict-full.mjs --csv <path> --out dict-packs/zh-en-dict-full-v2.json.gz
 *
 * 产物是独立压缩包，不进入安装包；用户在「设置 → 翻译」里导入后自动解压使用。
 * 加 --plain <path> 可同时输出未压缩 JSON（调试用）。
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, '..');

const argv = process.argv.slice(2);
const argValue = (name, fallback) => {
  const index = argv.indexOf(name);
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
};
const csvPath = resolve(
  argValue('--csv', process.env.ECDICT_CSV || '/tmp/ecdict.csv'),
);
const outPath = resolve(
  argValue(
    '--out',
    resolve(projectRoot, 'dict-packs/zh-en-dict-full-v2.json.gz'),
  ),
);
const plainPath = argValue('--plain', '');
const bundledPath = resolve(
  argValue('--bundled', resolve(projectRoot, 'public/zh-en-dict.json')),
);
const glossaryPath = resolve(here, 'zh-en-glossary.json');

/** 每个中文词条最多保留的英文候选数 */
const MAX_CANDIDATES = 10;
/** 收集阶段每个中文词条只保留排名最好的若干候选，避免长尾词占用内存 */
const TOP_KEEP = MAX_CANDIDATES + 2;
/** 中文词条最长长度（覆盖短语与常见整句翻译） */
const MAX_ZH_TERM_LENGTH = 32;
const RANK_NONE = 1e9;

const toPositiveInt = (value) => {
  if (!value) return 0;
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : 0;
};
const rankOf = (bnc, frq) => {
  const values = [toPositiveInt(frq), toPositiveInt(bnc)].filter(Boolean);
  return values.length ? Math.min(...values) : 0;
};

console.log(`读取 ECDICT：${csvPath}`);
const csvText = readFileSync(csvPath, 'utf8');

/** 解析 CSV，收下所有带中文释义的英文词 / 短语（含句子） */
const rows = [];
const seen = new Map();
{
  let field = '';
  let row = [];
  let quoted = false;
  let isHeader = true;
  const flushRow = () => {
    row.push(field);
    field = '';
    if (isHeader) {
      isHeader = false;
    } else if (row.length >= 10) {
      const word = (row[0] || '').trim();
      if (
        word &&
        word.length <= 60 &&
        /^[A-Za-z][A-Za-z' .()-]*$/.test(word) &&
        !seen.has(word.toLowerCase())
      ) {
        const translation = (row[3] || '')
          .replace(/\\n/g, '\n')
          .replace(/\r/g, '')
          .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
          .trim();
        if (translation) {
          seen.set(word.toLowerCase(), true);
          rows.push({
            word,
            phonetic: (row[1] || '').trim(),
            translation,
            rank: rankOf(row[8], row[9]) || RANK_NONE,
          });
        }
      }
    }
    row = [];
  };
  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText[i];
    if (quoted) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      flushRow();
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (field || row.length) flushRow();
}

// 常用词排前面：查词时同词条优先展示高频义项，排序索引更稳定
rows.sort((a, b) => a.rank - b.rank || a.word.localeCompare(b.word));
console.log(`英文词条：${rows.length}`);

const words = [];
const wordIndex = new Map();

/** 写入 / 复用一条英文词条（返回其在 w 数组中的下标） */
function ensureWord(word, phonetic, translation) {
  const clean = String(word || '').trim();
  if (!clean) return -1;
  const key = clean.toLowerCase();
  const exists = wordIndex.get(key);
  if (exists !== undefined) return exists;
  const index = words.length;
  words.push([
    clean,
    String(phonetic || '').trim(),
    String(translation || '')
      .replace(/\n/g, '\\n')
      .trim(),
  ]);
  wordIndex.set(key, index);
  return index;
}

for (const row of rows) {
  ensureWord(row.word, row.phonetic, row.translation);
}

/** 内置词典全量并入（补全计算机 / 开发术语等 ECDICT 未收的释义） */
let bundled = { w: [], z: {} };
try {
  bundled = JSON.parse(readFileSync(bundledPath, 'utf8'));
} catch {
  console.warn(`未读到内置词典 ${bundledPath}，跳过叠加`);
}

for (const item of Array.isArray(bundled.w) ? bundled.w : []) {
  if (!Array.isArray(item)) continue;
  ensureWord(item[0], item[1], item[2]);
}

/**
 * 中文释义 → 中文词条候选。
 * 只保留排名较好的 TOP_KEEP 个候选并在收集时就按 (rank, index) 淘汰最差的，
 * 否则“的 / 是”这类单字会收集出几十万条无用候选。
 */
const termBuckets = new Map();
const isBetter = (a, b) => a[1] < b[1] || (a[1] === b[1] && a[0] < b[0]);
function addTermCandidate(term, index, rank) {
  let bucket = termBuckets.get(term);
  if (!bucket) {
    bucket = [];
    termBuckets.set(term, bucket);
  }
  const candidate = [index, rank];
  if (bucket.length < TOP_KEEP) {
    bucket.push(candidate);
    return;
  }
  let worst = 0;
  for (let i = 1; i < bucket.length; i += 1) {
    if (isBetter(bucket[worst], bucket[i])) worst = i;
  }
  if (isBetter(candidate, bucket[worst])) bucket[worst] = candidate;
}

/** 从中文释义中拆出中文词条（去掉词性、括号注释、人名地名等噪声） */
function extractSenses(translation) {
  const senses = [];
  for (const rawLine of translation.split('\n')) {
    const original = rawLine.trim();
    if (!original) continue;
    if (/^(?:abbr|pref|suf)\./i.test(original)) continue;
    if (/人名|地名|姓氏|男子名|女子名/.test(original)) continue;
    const line = original
      .replace(/\[[^\]]*\]|【[^】]*】/g, ' ')
      .replace(/\([^)]*\)|（[^）]*）/g, ' ')
      .replace(
        /^(?:\s*(?:n|v|vt|vi|a|adj|ad|adv|prep|conj|pron|int|interj|num|art|aux|abbr|pref|suf|pl)\.\s*)+/i,
        '',
      )
      .replace(/\.{2,}|…+/g, ' ')
      .replace(/[!?！？。]+/g, ' ');
    const parts = line
      .split(/[，,；;、/|]+/)
      .map((part) =>
        part.trim().replace(/^[·•\s"“”'‘’ -]+|[·•\s"“”'‘’ -]+$/g, ''),
      )
      .filter(Boolean);
    // 整行只有一条中文（多为短语 / 整句翻译）时优先于普通词义
    const exactLine = parts.length === 1;
    for (const term of parts) {
      if (!term || term.length > MAX_ZH_TERM_LENGTH) continue;
      if (!/^[\u3400-\u9fff]+$/.test(term)) continue;
      senses.push({ term, exact: exactLine });
    }
  }
  return senses;
}

for (let index = 0; index < rows.length; index += 1) {
  const row = rows[index];
  const indexByWord = wordIndex.get(row.word.toLowerCase());
  if (indexByWord === undefined) continue;
  const rowSeen = new Set();
  for (const sense of extractSenses(row.translation)) {
    if (rowSeen.has(sense.term)) continue;
    rowSeen.add(sense.term);
    addTermCandidate(sense.term, indexByWord, sense.exact ? 0 : row.rank);
  }
}

const finalZh = new Map();
for (const [term, bucket] of termBuckets) {
  bucket.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  finalZh.set(
    term,
    bucket.slice(0, MAX_CANDIDATES).map(([index]) => index),
  );
}
termBuckets.clear();

/** 把更权威的候选插到词条最前面（去重并截断） */
function prependZh(term, ids) {
  const merged = [];
  const prev = finalZh.get(term) || [];
  for (const id of [...ids, ...prev]) {
    if (id >= 0 && !merged.includes(id)) merged.push(id);
  }
  if (merged.length) finalZh.set(term, merged.slice(0, MAX_CANDIDATES));
}

// 内置小词库里整理好的候选优先，保证“缓存 / 路由 / 省份”等常用词结果不变差
for (const [term, ids] of Object.entries(bundled.z || {})) {
  if (!Array.isArray(ids)) continue;
  const list = ids
    .map((index) => bundled.w?.[index])
    .filter(Array.isArray)
    .map((item) => ensureWord(item[0], item[1], item[2]));
  prependZh(term, list);
}

// 自建编程术语表优先
const glossary = JSON.parse(readFileSync(glossaryPath, 'utf8'));
for (const [term, value] of Object.entries(glossary)) {
  const list = (Array.isArray(value) ? value : [value])
    .map((item) => String(item).trim())
    .filter(Boolean);
  const ids = list.map((raw) => {
    const existing = wordIndex.get(raw.toLowerCase());
    if (existing !== undefined) return existing;
    return ensureWord(raw, '', `[计] ${term}`);
  });
  prependZh(term, ids);
}

const zh = {};
for (const [term, ids] of finalZh) {
  zh[term] = ids;
}

const meta = {
  version: 2,
  words: words.length,
  terms: Object.keys(zh).length,
  builtAt: new Date().toISOString(),
};
const json = JSON.stringify({ v: 2, meta, w: words, z: zh });

if (plainPath) {
  const target = resolve(plainPath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, json, 'utf8');
  console.log(`未压缩副本：${target}`);
}

mkdirSync(dirname(outPath), { recursive: true });
const compressed = gzipSync(json, { level: 9 });
writeFileSync(outPath, compressed);
const rawMB = (Buffer.byteLength(json, 'utf8') / 1048576).toFixed(1);
const gzMB = (statSync(outPath).size / 1048576).toFixed(1);
console.log(
  `输出 ${outPath}\n  英文词条 ${meta.words} 个，中文词条 ${meta.terms} 条\n  原始 ${rawMB} MB → 压缩 ${gzMB} MB`,
);
