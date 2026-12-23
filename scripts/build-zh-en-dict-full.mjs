#!/usr/bin/env node
/**
 * 生成「完整双解离线词库」压缩包（.json.gz）：
 *   中 → 英：ECDICT 全量中文释义反查词条 + CC-CEDICT 汉英词典 + 现代技术 / 医疗术语表
 *   英 → 中：ECDICT 全量英文单词 / 短语 / 例句词条 + CC-CEDICT 反向补全的现代词
 *
 * 数据来源：
 *   - ECDICT（MIT，https://github.com/skywind3000/ECDICT）
 *   - CC-CEDICT（CC BY-SA 3.0，https://www.mdbg.net/chinese/dictionary?page=cc-cedict）
 *
 * 用法：
 *   node scripts/build-zh-en-dict-full.mjs --csv /path/to/ecdict.csv
 *   node scripts/build-zh-en-dict-full.mjs --csv <path> --cedict <path> --out dict-packs/zh-en-dict-full-v3.json.gz
 *
 * 产物是独立压缩包，不进入安装包；用户在「设置 → 翻译」里导入后自动解压使用。
 * 加 --plain <path> 可同时输出未压缩 JSON（调试用）。
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, '..');

const argv = process.argv.slice(2);
const argValue = (name, fallback) => {
  const index = argv.indexOf(name);
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
};
const DICT_VERSION = 3;
const csvPath = resolve(
  argValue(
    '--csv',
    process.env.ECDICT_CSV ||
      'C:/Users/Administrator/AppData/Local/Temp/ecdict.csv',
  ),
);
const cedictPath = resolve(
  argValue('--cedict', resolve(projectRoot, '.cache-dict/cedict.txt.gz')),
);
const outPath = resolve(
  argValue(
    '--out',
    resolve(projectRoot, 'dict-packs/zh-en-dict-full-v3.json.gz'),
  ),
);
const plainPath = argValue('--plain', '');
const bundledPath = resolve(
  argValue('--bundled', resolve(projectRoot, 'public/zh-en-dict.json')),
);
const glossaryPath = resolve(here, 'zh-en-glossary.json');
const modernGlossaryPath = resolve(here, 'zh-en-glossary-modern.json');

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
function applyGlossary(map) {
  for (const [term, value] of Object.entries(map || {})) {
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
}
applyGlossary(glossary);

// CC-CEDICT 汉英词典：权威中文词条与英文释义（优先于 ECDICT 反查）
function cleanCedictGloss(raw) {
  let text = raw.trim();
  if (!text) return '';
  if (
    /^(?:CL:|surname |variant of|old variant|see |see also|also |erhua variant|used in|Taiwan pr\.|Japanese variant|Korean variant|lit\.|fig\.|onom\.|mw[.:])/i.test(
      text,
    )
  ) {
    return '';
  }
  // 去掉括号注释（含繁体 / 说明文字），保留主体英文
  text = text
    .replace(/（[^）]*）|\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // "A or B" 取首个（如 "Weixin or WeChat"）
  const orIndex = text.indexOf(' or ');
  if (orIndex > 0 && !/\bmore or less\b/i.test(text)) {
    const head = text.slice(0, orIndex).trim();
    if (/^[A-Za-z][A-Za-z' -]*$/.test(head)) text = head;
  }
  text = text.replace(/^to\s+/i, '').replace(/^to\s+/i, '');
  text = text.replace(/[.;,]+$/g, '').trim();
  if (!text || text.length > 42) return '';
  if (text.split(' ').length > 5) return '';
  if (!/^[A-Za-z][A-Za-z0-9' .&/-]*$/.test(text)) return '';
  return text;
}

let cedictEntries = 0;
let cedictAddedWords = 0;
try {
  const file = readFileSync(cedictPath);
  const isGzip = file[0] === 0x1f && file[1] === 0x8b;
  const text = (isGzip ? gunzipSync(file) : file).toString('utf8');
  const createdTerms = new Map();
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(\S+) (\S+) \[([^\]]*)\] \/(.+)\/\s*$/);
    if (!match) continue;
    const [, trad, simp, , defsRaw] = match;
    const terms = [simp];
    if (trad !== simp) terms.push(trad);
    if (!simp || simp.length > MAX_ZH_TERM_LENGTH) continue;
    const ids = [];
    for (const def of defsRaw.split('/')) {
      const gloss = cleanCedictGloss(def);
      if (!gloss) continue;
      let idx = wordIndex.get(gloss.toLowerCase());
      if (idx === undefined) {
        idx = ensureWord(gloss, '', simp);
        if (idx < 0) continue;
        const list = createdTerms.get(idx);
        if (list) {
          if (!list.includes(simp)) list.push(simp);
        } else {
          createdTerms.set(idx, [simp]);
        }
        cedictAddedWords += 1;
      }
      if (!ids.includes(idx)) ids.push(idx);
      if (ids.length >= 6) break;
    }
    if (!ids.length) continue;
    cedictEntries += 1;
    for (const term of terms) {
      if (!/^[\u3400-\u9fff]+$/.test(term)) continue;
      prependZh(term, ids);
    }
  }
  // 新补的英文词（如 blockchain / outpatient）：用中文词条充当它的中文释义
  for (const [index, list] of createdTerms) {
    words[index][2] = list.slice(0, 3).join('；');
  }
  console.log(
    `CC-CEDICT：${cedictEntries} 条词目，新增英文词 ${cedictAddedWords} 个`,
  );
} catch (err) {
  console.warn(`未读到 CC-CEDICT（${cedictPath}），跳过：${err.message}`);
}

// 现代技术 / 医疗项目术语表：优先级最高（覆盖 ECDICT 与 CC-CEDICT）
function applyEnglishGlossary(map) {
  for (const [word, zh] of Object.entries(map || {})) {
    const cleanWord = String(word).trim();
    const cleanZh = String(zh || '').trim();
    if (!cleanWord || !cleanZh) continue;
    const existing = wordIndex.get(cleanWord.toLowerCase());
    if (existing === undefined) {
      ensureWord(cleanWord, '', cleanZh);
      continue;
    }
    const current = words[existing][2];
    if (!current.includes(cleanZh)) {
      words[existing][2] = current ? `${current}\\n${cleanZh}` : cleanZh;
    }
  }
}
try {
  const modern = JSON.parse(readFileSync(modernGlossaryPath, 'utf8'));
  const { __en: englishTerms, ...zhTerms } = modern;
  applyGlossary(zhTerms);
  applyEnglishGlossary(englishTerms);
  console.log(
    `现代术语表：中文 ${Object.keys(zhTerms).length} 条，英文 ${Object.keys(englishTerms || {}).length} 条`,
  );
} catch (err) {
  console.warn(
    `未读到现代术语表（${modernGlossaryPath}），跳过：${err.message}`,
  );
}

const zh = {};
for (const [term, ids] of finalZh) {
  zh[term] = ids;
}

const meta = {
  version: DICT_VERSION,
  words: words.length,
  terms: Object.keys(zh).length,
  builtAt: new Date().toISOString(),
};
const json = JSON.stringify({ v: DICT_VERSION, meta, w: words, z: zh });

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
