/**
 * Vue SFC `<script>` 段的 TypeScript 补全：
 * `.vue` 模型的語言是 vue，TS worker 不会直接为它提供补全。
 * 这里把 script 段内容镜像成一份隐藏的 .ts/.js 模型交给 TS worker，
 * 光标在 script 段内时把 TS 的补全结果映射回 vue 模型坐标。
 */
import * as monaco from 'monaco-editor';

import { vueBlockAt, vueBlockRanges } from './vue-sfc-context';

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

let provider: monaco.languages.CompletionItemProvider | null = null;
let providerDisposable: { dispose(): void } | null = null;

export function installIdeVueScript() {
  if (providerDisposable) return;
  const getWorker = awaitableWorker();
  provider = {
    triggerCharacters: ['.'],
    async provideCompletionItems(model, position) {
      if (model.getLanguageId() !== 'vue') return { suggestions: [] };
      const offset = model.getOffsetAt(position);
      if (vueBlockAt(model.getValue(), offset) !== 'script') {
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
        const worker = await getWorker(shadow.uri);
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
        const worker = await getWorker(monaco.Uri.parse(meta.shadowUri));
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
}

export function uninstallIdeVueScript() {
  providerDisposable?.dispose();
  providerDisposable = null;
  provider = null;
}

function awaitableWorker() {
  return async (uri: monaco.Uri) => {
    const factory = await monaco.typescript.getTypeScriptWorker();
    return factory(uri);
  };
}
