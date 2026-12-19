/**
 * Vue SFC `<script>` 段的 TypeScript 补全：
 * `.vue` 模型的語言是 vue，TS worker 不会直接为它提供补全。
 * 这里把 script 段内容镜像成一份隐藏的 .ts/.js 模型交给 TS worker，
 * 光标在 script 段内时把 TS 的补全结果映射回 vue 模型坐标。
 */
import * as monaco from 'monaco-editor';

import { vueBlockAt, vueBlockRanges } from './vue-sfc-context';
import { analyzeVueSfc } from './ide-vue-diagnostics';
import {
  findModuleSpecifierContext,
  findNamedImportContext,
} from './ide-import-context';
import { isIdeImportCompletionActive } from './ide-import-completion';
import {
  disposeIdeProviderSlot,
  trackIdeProviderSlot,
} from './ide-provider-registry';

type ShadowEntry = {
  shadow: monaco.editor.ITextModel;
  /** 最近一次同步进 shadow 的文本，用来跳过重复 setValue */
  text: string;
};

const shadows = new Map<string, ShadowEntry>();

type ScriptBlock = {
  start: number;
  end: number;
  text: string;
  lang: 'ts' | 'js';
};

function findScriptBlock(model: monaco.editor.ITextModel): ScriptBlock | null {
  const source = model.getValue();
  const range = vueBlockRanges(source).find((item) => item.block === 'script');
  if (!range) return null;
  const openStart = source.lastIndexOf('<script', range.start);
  const openTag = openStart >= 0 ? source.slice(openStart, range.start) : '';
  const isTs = /\blang\s*=\s*["']tsx?["']/i.test(openTag);
  return {
    start: range.start,
    end: range.end,
    text: source.slice(range.start, range.end),
    lang: isTs ? 'ts' : 'js',
  };
}

function getShadowModel(
  model: monaco.editor.ITextModel,
  block: ScriptBlock,
): monaco.editor.ITextModel {
  const key = model.uri.toString();
  const languageId = block.lang === 'ts' ? 'typescript' : 'javascript';
  let entry = shadows.get(key);
  if (
    !entry ||
    entry.shadow.isDisposed() ||
    entry.shadow.getLanguageId() !== languageId
  ) {
    if (entry && !entry.shadow.isDisposed()) entry.shadow.dispose();
    const shadowUri = monaco.Uri.from({
      scheme: model.uri.scheme,
      path: `${model.uri.path}.__script__.${block.lang}`,
    });
    const stale = monaco.editor.getModel(shadowUri);
    if (stale) stale.dispose();
    const shadow = monaco.editor.createModel(block.text, languageId, shadowUri);
    entry = { shadow, text: block.text };
    shadows.set(key, entry);
    const created = entry;
    model.onWillDispose(() => {
      const current = shadows.get(key);
      if (current !== created) return;
      shadows.delete(key);
      if (!created.shadow.isDisposed()) created.shadow.dispose();
    });
  } else if (entry.text !== block.text) {
    entry.shadow.setValue(block.text);
    entry.text = block.text;
  }
  return entry.shadow;
}

type TsCompletionEntry = {
  name: string;
  kind?: string;
  kindModifiers?: string;
  sortText?: string;
  insertText?: string;
  replacementSpan?: { start: number; length: number };
};

type TsCompletionInfo =
  | {
      entries?: TsCompletionEntry[];
    }
  | null
  | undefined;

type TsDisplayPart = { text: string };

type TsCompletionDetails =
  | {
      name?: string;
      kind?: string;
      displayParts?: TsDisplayPart[];
      documentation?: TsDisplayPart[];
      tags?: { name: string; text?: string | TsDisplayPart[] }[];
    }
  | null
  | undefined;

type ResolvableItem = monaco.languages.CompletionItem & {
  __vueScript?: {
    shadowUri: string;
    offset: number;
    entryName: string;
  };
};

function kindToMonaco(
  kind: string | undefined,
): monaco.languages.CompletionItemKind {
  const K = monaco.languages.CompletionItemKind;
  switch (kind) {
    case 'primitive type':
    case 'keyword':
      return K.Keyword;
    case 'var':
    case 'local var':
      return K.Variable;
    case 'const':
    case 'let':
      return K.Constant;
    case 'property':
    case 'getter':
    case 'setter':
      return K.Field;
    case 'function':
    case 'method':
    case 'construct':
    case 'call':
    case 'index':
      return K.Function;
    case 'enum':
      return K.Enum;
    case 'module':
      return K.Module;
    case 'class':
      return K.Class;
    case 'interface':
      return K.Interface;
    case 'type':
      return K.TypeParameter;
    case 'parameter':
      return K.Variable;
    default:
      return K.Property;
  }
}

function displayPartsText(parts: TsDisplayPart[] | undefined): string {
  return parts ? parts.map((part) => part.text).join('') : '';
}

function documentationText(details: TsCompletionDetails): string {
  if (!details) return '';
  let text = displayPartsText(details.documentation);
  for (const tag of details.tags ?? []) {
    text += `\n\n@${tag.name}`;
    if (typeof tag.text === 'string') text += ` ${tag.text}`;
    else if (Array.isArray(tag.text)) text += ` ${displayPartsText(tag.text)}`;
  }
  return text.trim();
}

const VUE_SCRIPT_SLOT = 'completion:vue-script';
let provider: monaco.languages.CompletionItemProvider | null = null;
let providerDisposable: { dispose(): void } | null = null;

// ---- <script> 语义诊断：把 TS worker 对 shadow 模型的诊断映射回 .vue 模型 ----

const VUE_DIAGNOSTIC_OWNER = 'typescript';
const DIAGNOSTIC_DEBOUNCE_MS = 450;
/** shadow 模型看不到项目内 .ts / .vue 文件与模板，这些诊断会误报，直接忽略 */
const IGNORED_DIAGNOSTIC_CODES = new Set([
  2307, // Cannot find module
  2792, // Cannot find module（拼写建议）
  7016, // Could not find a declaration file for module
  6133, // 声明未使用（组件可能只在模板里使用）
  6192, // 声明未使用（JS）
  6196, // 声明未使用
  6198, // 声明未使用
  6199, // 声明未使用
]);
const IGNORED_MISSING_NAMES = new Set([
  'defineProps',
  'defineEmits',
  'defineExpose',
  'withDefaults',
  'defineOptions',
  'defineSlots',
  'defineModel',
]);

type WorkerDiagnostic = {
  start?: number;
  length?: number;
  code: number;
  category?: number;
  messageText:
    | string
    | { messageText: string; next?: unknown; message?: string };
};

function flattenDiagnosticMessage(
  message: WorkerDiagnostic['messageText'],
): string {
  if (typeof message === 'string') return message;
  if (!message || typeof message !== 'object') return '';
  let text = message.messageText ?? message.message ?? '';
  let next = message.next as WorkerDiagnostic['messageText'] | undefined;
  while (next) {
    if (typeof next === 'string') {
      text += ` ${next}`;
      break;
    }
    text += ` ${next.messageText ?? ''}`;
    next = next.next as WorkerDiagnostic['messageText'] | undefined;
  }
  return text.trim();
}

async function collectVueDiagnostics(
  model: monaco.editor.ITextModel,
  block: ScriptBlock,
): Promise<monaco.editor.IMarkerData[]> {
  const shadow = getShadowModel(model, block);
  const worker = await createScriptWorker(shadow.uri);
  const shadowUri = shadow.uri.toString();
  const [syntactic, semantic] = await Promise.all([
    worker.getSyntacticDiagnostics(shadowUri) as unknown as Promise<
      WorkerDiagnostic[]
    >,
    worker.getSemanticDiagnostics(shadowUri) as unknown as Promise<
      WorkerDiagnostic[]
    >,
  ]);
  const markers: monaco.editor.IMarkerData[] = [];
  const seen = new Set<string>();
  for (const item of [...(syntactic ?? []), ...(semantic ?? [])]) {
    if (!item || typeof item.code !== 'number') continue;
    if (IGNORED_DIAGNOSTIC_CODES.has(item.code)) continue;
    const start = item.start;
    if (typeof start !== 'number' || start < 0 || start > block.text.length)
      continue;
    const message = flattenDiagnosticMessage(item.messageText);
    if (!message) continue;
    if (item.code === 2304) {
      const nameMatch = /^Cannot find name '([^']+)'/.exec(message);
      if (nameMatch && IGNORED_MISSING_NAMES.has(nameMatch[1]!)) continue;
    }
    const length = Math.max(1, item.length ?? 1);
    const endOffset = Math.min(block.text.length, start + length);
    const from = model.getPositionAt(block.start + start);
    const to = model.getPositionAt(block.start + endOffset);
    const key = `${item.code}|${start}|${message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    markers.push({
      severity:
        item.category === 1
          ? monaco.MarkerSeverity.Error
          : monaco.MarkerSeverity.Warning,
      message,
      source: 'typescript',
      code: String(item.code),
      startLineNumber: from.lineNumber,
      startColumn: from.column,
      endLineNumber: to.lineNumber,
      endColumn: to.column,
    });
  }
  return markers;
}

const diagnosticTimers = new Map<string, ReturnType<typeof setTimeout>>();
const diagnosticVersions = new Map<string, number>();
const diagnosticModels = new Map<string, monaco.editor.ITextModel>();
const diagnosticSubs = new Map<string, { dispose(): void }[]>();
let diagnosticCreateSub: { dispose(): void } | null = null;

/** SFC 结构错误（模板/脚本块未闭合、多余结束标签、模板标签不配对）映射成 markers */
function collectStructureMarkers(
  model: monaco.editor.ITextModel,
): monaco.editor.IMarkerData[] {
  const source = model.getValue();
  return analyzeVueSfc(source).map((item) => {
    const start = Math.min(Math.max(0, item.offset), source.length);
    const end = Math.min(source.length, start + Math.max(1, item.length));
    const from = model.getPositionAt(start);
    const to = model.getPositionAt(end);
    return {
      severity:
        item.severity === 'warning'
          ? monaco.MarkerSeverity.Warning
          : monaco.MarkerSeverity.Error,
      message: item.message,
      source: 'vue',
      code: item.code,
      startLineNumber: from.lineNumber,
      startColumn: from.column,
      endLineNumber: to.lineNumber,
      endColumn: to.column,
    };
  });
}

function scheduleVueDiagnostics(model: monaco.editor.ITextModel) {
  const key = model.uri.toString();
  const version = (diagnosticVersions.get(key) ?? 0) + 1;
  diagnosticVersions.set(key, version);
  const previous = diagnosticTimers.get(key);
  if (previous) clearTimeout(previous);
  diagnosticTimers.set(
    key,
    setTimeout(() => {
      diagnosticTimers.delete(key);
      if (model.isDisposed()) return;
      const structureMarkers = collectStructureMarkers(model);
      const block = findScriptBlock(model);
      if (!block || !block.text.trim()) {
        monaco.editor.setModelMarkers(
          model,
          VUE_DIAGNOSTIC_OWNER,
          structureMarkers,
        );
        return;
      }
      void collectVueDiagnostics(model, block)
        .then((markers) => {
          if (model.isDisposed()) return;
          if (diagnosticVersions.get(key) !== version) return;
          monaco.editor.setModelMarkers(model, VUE_DIAGNOSTIC_OWNER, [
            ...structureMarkers,
            ...markers,
          ]);
        })
        .catch(() => {
          // worker 尚未就绪 / 被销毁时至少保留结构错误，语法诊断下次编辑再试
          if (model.isDisposed()) return;
          if (diagnosticVersions.get(key) !== version) return;
          monaco.editor.setModelMarkers(
            model,
            VUE_DIAGNOSTIC_OWNER,
            structureMarkers,
          );
        });
    }, DIAGNOSTIC_DEBOUNCE_MS),
  );
}

function attachVueDiagnostics(model: monaco.editor.ITextModel) {
  if (model.getLanguageId() !== 'vue') return;
  const key = model.uri.toString();
  if (diagnosticModels.has(key)) return;
  diagnosticModels.set(key, model);
  const contentSub = model.onDidChangeContent(() => {
    scheduleVueDiagnostics(model);
  });
  const disposeSub = model.onWillDispose(() => {
    const timer = diagnosticTimers.get(key);
    if (timer) clearTimeout(timer);
    diagnosticTimers.delete(key);
    diagnosticVersions.delete(key);
    diagnosticModels.delete(key);
    const subs = diagnosticSubs.get(key);
    if (subs) {
      for (const sub of subs) sub.dispose();
      diagnosticSubs.delete(key);
    }
  });
  diagnosticSubs.set(key, [contentSub, disposeSub]);
  scheduleVueDiagnostics(model);
}

function installVueDiagnostics() {
  if (diagnosticCreateSub) return;
  diagnosticCreateSub = monaco.editor.onDidCreateModel(attachVueDiagnostics);
  for (const model of monaco.editor.getModels()) attachVueDiagnostics(model);
}

function uninstallVueDiagnostics() {
  diagnosticCreateSub?.dispose();
  diagnosticCreateSub = null;
  for (const timer of diagnosticTimers.values()) clearTimeout(timer);
  diagnosticTimers.clear();
  diagnosticVersions.clear();
  for (const subs of diagnosticSubs.values()) {
    for (const sub of subs) sub.dispose();
  }
  diagnosticSubs.clear();
  for (const model of diagnosticModels.values()) {
    if (!model.isDisposed()) {
      monaco.editor.setModelMarkers(model, VUE_DIAGNOSTIC_OWNER, []);
    }
  }
  diagnosticModels.clear();
}

/** extraLib / 语言配置变化后，让所有已打开 .vue 重新采集脚本诊断（如注入 auto-imports.d.ts 后） */
export function refreshIdeVueDiagnostics(): void {
  for (const model of diagnosticModels.values()) {
    if (!model.isDisposed()) scheduleVueDiagnostics(model);
  }
}

export function installIdeVueScript() {
  if (providerDisposable) return;
  installVueDiagnostics();
  provider = {
    triggerCharacters: ['.'],
    async provideCompletionItems(model, position) {
      if (model.getLanguageId() !== 'vue') return { suggestions: [] };
      const text = model.getValue();
      const offset = model.getOffsetAt(position);
      if (vueBlockAt(text, offset) !== 'script') {
        return { suggestions: [] };
      }
      // import 路径与命名导入交给依赖导入补全插件（否则会和 TS worker 结果各出一份）
      if (
        isIdeImportCompletionActive() &&
        (findNamedImportContext(text, offset) ||
          findModuleSpecifierContext(text, offset))
      ) {
        return { suggestions: [] };
      }
      const block = findScriptBlock(model);
      if (!block || offset < block.start || offset > block.end) {
        return { suggestions: [] };
      }
      const shadow = getShadowModel(model, block);
      const shadowOffset = offset - block.start;
      let info: TsCompletionInfo;
      try {
        const worker = await createScriptWorker(shadow.uri);
        info = (await worker.getCompletionsAtPosition(
          shadow.uri.toString(),
          shadowOffset,
        )) as TsCompletionInfo;
      } catch {
        return { suggestions: [] };
      }
      if (!info?.entries?.length || model.isDisposed()) {
        return { suggestions: [] };
      }

      const word = model.getWordUntilPosition(position);
      const wordRange = new monaco.Range(
        position.lineNumber,
        word.startColumn,
        position.lineNumber,
        word.endColumn,
      );
      const suggestions: ResolvableItem[] = info.entries.map((entry) => {
        let range = wordRange;
        if (entry.replacementSpan) {
          const startOffset = block.start + entry.replacementSpan.start;
          const p1 = model.getPositionAt(startOffset);
          const p2 = model.getPositionAt(
            startOffset + entry.replacementSpan.length,
          );
          range = new monaco.Range(
            p1.lineNumber,
            p1.column,
            p2.lineNumber,
            p2.column,
          );
        }
        const deprecated = (entry.kindModifiers ?? '').includes('deprecated');
        const item: ResolvableItem = {
          label: entry.name,
          kind: kindToMonaco(entry.kind),
          insertText: entry.insertText ?? entry.name,
          sortText: entry.sortText ?? entry.name,
          filterText: entry.name,
          range,
          tags: deprecated
            ? [monaco.languages.CompletionItemTag.Deprecated]
            : undefined,
          __vueScript: {
            shadowUri: shadow.uri.toString(),
            offset: shadowOffset,
            entryName: entry.name,
          },
        };
        return item;
      });
      return { suggestions };
    },
    async resolveCompletionItem(item) {
      const meta = (item as ResolvableItem).__vueScript;
      if (!meta) return item;
      try {
        const worker = await createScriptWorker(
          monaco.Uri.parse(meta.shadowUri),
        );
        const details = (await worker.getCompletionEntryDetails(
          meta.shadowUri,
          meta.offset,
          meta.entryName,
        )) as TsCompletionDetails;
        if (!details) return item;
        const detailText = displayPartsText(details.displayParts);
        const doc = documentationText(details);
        return {
          ...item,
          detail: detailText || undefined,
          documentation: doc ? { value: doc } : undefined,
        };
      } catch {
        return item;
      }
    },
  };
  providerDisposable = monaco.languages.registerCompletionItemProvider(
    'vue',
    provider,
  );
  trackIdeProviderSlot(VUE_SCRIPT_SLOT, [providerDisposable]);
}

export function uninstallIdeVueScript() {
  disposeIdeProviderSlot(VUE_SCRIPT_SLOT);
  providerDisposable = null;
  provider = null;
  uninstallVueDiagnostics();
}

export type VueScriptBlock = ScriptBlock;

/** 仅取 `<script>` 块信息（不创建 shadow 模型） */
export function getVueScriptBlock(
  model: monaco.editor.ITextModel,
): ScriptBlock | null {
  if (model.isDisposed() || model.getLanguageId() !== 'vue') return null;
  return findScriptBlock(model);
}

/** 取 `<script>` 块与对应的隐藏 TS/JS shadow 模型（重命名 / 引用 / 补全共用） */
export function getVueScriptContext(
  model: monaco.editor.ITextModel,
): { block: ScriptBlock; shadow: monaco.editor.ITextModel } | null {
  const block = getVueScriptBlock(model);
  if (!block) return null;
  return { block, shadow: getShadowModel(model, block) };
}

/** 通过 TS worker 客户端调用脚本块语言服务 */
export async function getVueScriptWorker(shadowUri: monaco.Uri) {
  return createScriptWorker(shadowUri);
}

/**
 * 影子模型的语言决定走哪个 worker：JS 影子必须用 javascript worker。
 * 纯 JS 的 Vue 项目里没打开过 .ts 文件时 typescript 语言从未激活，
 * getTypeScriptWorker() 会直接拒绝（"TypeScript not registered!"），
 * 导致 <script setup> 的补全与诊断全空。
 */
function isJsShadow(uri: monaco.Uri): boolean {
  const shadow = monaco.editor.getModel(uri);
  if (shadow) return shadow.getLanguageId() === 'javascript';
  return uri.path.endsWith('.__script__.js');
}

async function createScriptWorker(uri: monaco.Uri) {
  const factory = isJsShadow(uri)
    ? await monaco.typescript.getJavaScriptWorker()
    : await monaco.typescript.getTypeScriptWorker();
  return factory(uri);
}
