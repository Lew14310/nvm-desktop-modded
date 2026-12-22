#!/usr/bin/env node
/**
 * 生成离线「中 → 英」单词词典：public/zh-en-dict.json
 *
 * 数据来源：ECDICT（MIT，https://github.com/skywind3000/ECDICT）
 * 用法：
 *   node scripts/build-zh-en-dict.mjs --csv /path/to/ecdict.csv
 *   node scripts/build-zh-en-dict.mjs --csv <path> --out public/zh-en-dict.json
 *
 * CSV 可取自 skywind3000/ECDICT 的 ecdict.csv，或 npm 包 ecdict 内
 * package/assets/ecdict.csv（两者内容一致）。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  argValue('--out', resolve(projectRoot, 'public/zh-en-dict.json')),
);

/** 词频 / 考试标签筛选门槛：控制在 3 万英文词左右 */
const MAX_RANK = 20000;
const MAX_CANDIDATES = 3;
/** 词条最佳候选低于此分数就丢弃（多为生僻专名/低频词义） */
const MIN_TERM_SCORE = 780;
/** 候选分数至少达到最佳候选的该比例才保留，压掉长尾误配 */
const MIN_RELATIVE_SCORE = 0.78;
const EXAM_TAGS = new Set([
  'zk',
  'gk',
  'cet4',
  'cet6',
  'ky',
  'toefl',
  'ielts',
  'gre',
]);
const STOP_TERMS = new Set([
  '的',
  '了',
  '是',
  '在',
  '和',
  '与',
  '及',
  '等',
  '或',
  '被',
  '把',
  '使',
  '将',
  '对',
  '向',
  '给',
  '为',
  '以',
  '于',
  '由',
  '自',
  '从',
  '到',
  '有',
  '无',
  '不',
  '没',
  '一个',
  '一种',
  '一些',
  '某个',
  '某种',
  '某人',
  '某物',
  '事物',
  '东西',
  '事情',
  '情况',
  '时候',
  '方面',
  '部分',
  '之类的',
  '等等',
]);

const glossaryPath = resolve(here, 'zh-en-glossary.json');
const glossary = JSON.parse(readFileSync(glossaryPath, 'utf8'));
const glossaryWords = new Set();
for (const value of Object.values(glossary)) {
  const list = Array.isArray(value) ? value : [value];
  for (const word of list) glossaryWords.add(String(word).toLowerCase());
}
const IDENTIFIER = /^[A-Za-z][A-Za-z0-9]*$/;

const toPositiveInt = (value) => {
  if (!value) return 0;
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : 0;
};
const rankOf = (bnc, frq) => {
  const values = [toPositiveInt(frq), toPositiveInt(bnc)].filter(Boolean);
  return values.length ? Math.min(...values) : 0;
};

/** 解析中文释义行，拆出中文词条；`[计]` 标记计算机领域义项 */
function extractSenses(translation) {
  const senses = [];
  const text = translation.replace(/\\n/g, '\n').replace(/\r/g, '');
  for (const rawLine of text.split('\n')) {
    let line = rawLine.trim();
    if (!line) continue;
    if (/^(?:abbr|pref|suf)\./i.test(line)) continue;
    if (/人名|地名|姓氏|男子名|女子名/.test(line)) continue;
    const comp = line.includes('[计]') || line.includes('【计】');
    line = line
      .replace(/\[[^\]]*\]|【[^】]*】/g, ' ')
      .replace(/\([^)]*\)|（[^）]*）/g, ' ')
      .replace(
        /^(?:\s*(?:n|v|vt|vi|a|adj|ad|adv|prep|conj|pron|int|interj|num|art|aux|abbr|pref|suf|pl)\.\s*)+/i,
        '',
      )
      .replace(/\.{2,}|…+/g, ' ');
    for (const rawPart of line.split(/[，,；;、/|]+/)) {
      const term = rawPart.trim().replace(/^[·•\s-]+|[·•\s-]+$/g, '');
      if (!term) continue;
      if (!/^[\u3400-\u9fff]+$/.test(term)) continue;
      if (term.length > 12) continue;
      if (STOP_TERMS.has(term)) continue;
      senses.push({ term, comp });
    }
  }
  return senses;
}

const cleanTranslation = (translation) =>
  translation
    .replace(/\\n/g, '\n')
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5)
    .join('\n')
    .slice(0, 280);

/** 按频率 / 标签 / 计算机义项筛出常用英文词 */
const selected = new Map();
const glossaryRows = new Map();

const handleRow = (row) => {
  if (row.length < 10) return;
  const word = (row[0] || '').trim().toLowerCase();
  if (!/^[a-z]{2,20}$/.test(word)) return;
  const translation = row[3] || '';
  if (!translation.trim()) return;
  const phonetic = (row[1] || '').trim();
  const tag = row[7] || '';
  const rank = rankOf(row[8], row[9]);
  const comp = translation.includes('[计]') || translation.includes('【计】');
  const tagged = tag.split(/\s+/).some((item) => EXAM_TAGS.has(item.trim()));
  const keep =
    glossaryWords.has(word) || (rank > 0 && rank <= MAX_RANK) || comp || tagged;
  if (!keep) return;
  if (glossaryWords.has(word) || rank > 0) {
    glossaryRows.set(word, { word, phonetic, translation, rank, comp, tagged });
  }
  if ((rank > 0 && rank <= MAX_RANK) || comp || tagged) {
    selected.set(word, { word, phonetic, translation, rank, comp, tagged });
  }
};

console.log(`读取 ECDICT：${csvPath}`);
const csvText = readFileSync(csvPath, 'utf8');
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
      handleRow(row);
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

console.log(`常用英文词：${selected.size}`);

const baseScore = (entry) => {
  let score = entry.rank > 0 ? Math.max(140, 1000 - entry.rank / 25) : 240;
  if (entry.tagged) score += 45;
  return score;
};

/** term → Map<englishWord, score> */
const termMap = new Map();
const addTerm = (term, word, score) => {
  let bucket = termMap.get(term);
  if (!bucket) {
    bucket = new Map();
    termMap.set(term, bucket);
  }
  const prev = bucket.get(word) || 0;
  if (score > prev) bucket.set(word, score);
};

for (const entry of selected.values()) {
  const wordScore = baseScore(entry);
  for (const sense of extractSenses(entry.translation)) {
    // 单字候选门槛更高，避免“去/做/好”之类噪声占位
    if (sense.term.length === 1 && !sense.comp && entry.rank > 6000) continue;
    addTerm(sense.term, entry.word, wordScore + (sense.comp ? 300 : 0));
  }
}

// 自建编程术语优先：保留原始大小写（selectAll 等复合命名），
// 在 ECDICT 中不存在时只能用第一候选，避免无释义的脏候选
const glossaryOrder = new Map();
const glossaryDisplay = new Map();
const glossaryTerms = new Set();
for (const [term, value] of Object.entries(glossary)) {
  const list = (Array.isArray(value) ? value : [value]).map((item) =>
    String(item).trim(),
  );
  list.forEach((raw, index) => {
    if (!IDENTIFIER.test(raw)) return;
    const key = raw.toLowerCase();
    const exists = selected.has(key) || glossaryRows.has(key);
    if (!exists && index > 0) return;
    const display = exists ? key : raw;
    glossaryOrder.set(`${term}\u0000${display}`, index);
    if (!exists) glossaryDisplay.set(display, term);
    glossaryTerms.add(term);
    addTerm(term, display, 9000 - index * 10);
  });
}

// 只保留有候选的词条；候选按分数截断，压掉低频误配
const picked = [];
for (const [term, bucket] of termMap) {
  const ranked = [...bucket.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  if (!ranked.length) continue;
  const best = ranked[0][1];
  if (best < MIN_TERM_SCORE) continue;
  const pool = glossaryTerms.has(term)
    ? ranked.filter(([, score]) => score >= 5000)
    : ranked.filter(([, score]) => score >= best * MIN_RELATIVE_SCORE);
  const candidates = pool.slice(0, MAX_CANDIDATES).map(([word]) => word);
  if (!candidates.length) continue;
  picked.push({ term, candidates });
}

// 收集真正被引用的英文词
const wordMeta = new Map();
for (const { term, candidates } of picked) {
  for (const word of candidates) {
    if (wordMeta.has(word)) continue;
    const g = glossaryOrder.get(`${term}\u0000${word}`);
    const row =
      selected.get(word.toLowerCase()) || glossaryRows.get(word.toLowerCase());
    const translation = row
      ? cleanTranslation(row.translation)
      : `[计] ${glossaryDisplay.get(word) || term}`;
    const phonetic = row?.phonetic || '';
    wordMeta.set(word, {
      word,
      phonetic,
      translation,
      score: (row ? baseScore(row) : 300) + (g === 0 ? 2000 : 0),
    });
  }
}

const words = [...wordMeta.values()].sort(
  (a, b) => b.score - a.score || a.word.localeCompare(b.word),
);
const wordIndex = new Map(words.map((item, index) => [item.word, index]));

const zh = {};
picked.sort((a, b) => a.term.localeCompare(b.term, 'zh-Hans-CN'));
for (const { term, candidates } of picked) {
  zh[term] = candidates.map((word) => wordIndex.get(word));
}

const payload = {
  v: 1,
  w: words.map((item) => [item.word, item.phonetic, item.translation]),
  z: zh,
};
mkdirSync(dirname(outPath), { recursive: true });
const json = JSON.stringify(payload);
writeFileSync(outPath, json, 'utf8');

const terms = picked.length;
const rawKB = (Buffer.byteLength(json, 'utf8') / 1024).toFixed(0);
console.log(
  `输出 ${outPath}\n  英文词 ${words.length} 个，中文词条 ${terms} 条，原始体积 ${rawKB} KB`,
);
