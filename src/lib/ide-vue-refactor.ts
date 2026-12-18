/**
 * Vue SFC `<script>` 段的重命名符号（F2）与查找引用（Shift+F12）：
 * 复用 ide-vue-script 的隐藏 TS shadow 模型，把 TS worker 返回的 shadow 偏移
 * 映射回真实 `.vue` 模型的坐标（支持同级 / 其它已打开的 .vue 文件里的引用）。
 */
import i18n from 'i18next';
import * as monaco from 'monaco-editor';

import {
  getVueScriptBlock,
  getVueScriptContext,
  getVueScriptWorker,
} from './ide-vue-script';

type TsSpan = { start: number; length: number };
type TsRenameInfo = {
  canRename?: boolean;
  localizedErrorMessage?: string;
  displayName?: string;
};
type TsRenameLocation = { fileName: string; textSpan: TsSpan };

type VueTsWorker = {
  getRenameInfo(
    fileName: string,
    position: number,
    options?: unknown,
  ): Promise<TsRenameInfo | undefined>;
  findRenameLocations(
    fileName: string,
    position: number,
    findInStrings: boolean,
    findInComments: boolean,
    providePrefixAndSuffixTextForRename: boolean,
  ): Promise<TsRenameLocation[] | undefined>;
  getReferencesAtPosition(
    fileName: string,
    position: number,
  ): Promise<TsRenameLocation[] | undefined>;
};

const SHADOW_SUFFIX = /\.__script__\.(ts|js)$/;

type ResolvedModel = {
  model: monaco.editor.ITextModel;
  blockStart: number;
};

/** 把 shadow 文件 URI（`xxx.vue.__script__.ts`）还原成对应的真实 vue 模型与脚本偏移 */
function resolveVueModelForShadowFile(fileName: string): ResolvedModel | null {
  let uri: monaco.Uri;
  try {
    uri = monaco.Uri.parse(fileName);
  } catch {
    return null;
  }
  const match = SHADOW_SUFFIX.exec(uri.path);
  if (!match) return null;
  const realPath = uri.path.slice(0, match.index);
  for (const model of monaco.editor.getModels()) {
    if (
      model.getLanguageId() !== 'vue' ||
      model.uri.scheme !== uri.scheme ||
      model.uri.path !== realPath
    ) {
      continue;
    }
    const block = getVueScriptBlock(model);
    if (!block) continue;
    return { model, blockStart: block.start };
  }
  return null;
}

function toRange(resolved: ResolvedModel, span: TsSpan): monaco.Range | null {
  const model = resolved.model;
  const start = resolved.blockStart + span.start;
  const end = start + Math.max(0, span.length);
  if (start < 0 || end > model.getValueLength()) return null;
  const from = model.getPositionAt(start);
  const to = model.getPositionAt(end);
  return new monaco.Range(
    from.lineNumber,
    from.column,
    to.lineNumber,
    to.column,
  );
}

const renameProvider: monaco.languages.RenameProvider = {
  async provideRenameEdits(model, position, newName) {
    const context = getVueScriptContext(model);
    if (!context) {
      return {
        edits: [],
        rejectReason: i18n.t('WebIde-Rename-OnlyScript'),
      };
    }
    const offset = model.getOffsetAt(position);
    if (offset < context.block.start || offset > context.block.end) {
      return {
        edits: [],
        rejectReason: i18n.t('WebIde-Rename-OnlyScript'),
      };
    }
    try {
      const worker = (await getVueScriptWorker(
        context.shadow.uri,
      )) as unknown as VueTsWorker;
      const shadowUri = context.shadow.uri.toString();
      const localOffset = offset - context.block.start;
      const info = await worker.getRenameInfo(shadowUri, localOffset, {});
      if (!info?.canRename) {
        return {
          edits: [],
          rejectReason:
            info?.localizedErrorMessage || i18n.t('WebIde-Rename-NotAllowed'),
        };
      }
      const locations =
        (await worker.findRenameLocations(
          shadowUri,
          localOffset,
          false,
          false,
          false,
        )) ?? [];
      if (!locations.length) return { edits: [] };
      const edits: monaco.languages.IWorkspaceTextEdit[] = [];
      for (const location of locations) {
        const resolved = resolveVueModelForShadowFile(location.fileName);
        if (!resolved) continue;
        const range = toRange(resolved, location.textSpan);
        if (!range) continue;
        edits.push({
          resource: resolved.model.uri,
          versionId: resolved.model.getVersionId(),
          textEdit: { range, text: newName },
        });
      }
      return { edits };
    } catch {
      return { edits: [] };
    }
  },
};

const referenceProvider: monaco.languages.ReferenceProvider = {
  async provideReferences(model, position) {
    const context = getVueScriptContext(model);
    if (!context) return [];
    const offset = model.getOffsetAt(position);
    if (offset < context.block.start || offset > context.block.end) return [];
    try {
      const worker = (await getVueScriptWorker(
        context.shadow.uri,
      )) as unknown as VueTsWorker;
      const refs =
        (await worker.getReferencesAtPosition(
          context.shadow.uri.toString(),
          offset - context.block.start,
        )) ?? [];
      const locations: monaco.languages.Location[] = [];
      const seen = new Set<string>();
      for (const ref of refs) {
        const resolved = resolveVueModelForShadowFile(ref.fileName);
        if (!resolved) continue;
        const range = toRange(resolved, ref.textSpan);
        if (!range) continue;
        const key = `${resolved.model.uri.toString()}:${range.startLineNumber}:${range.startColumn}:${range.endLineNumber}:${range.endColumn}`;
        if (seen.has(key)) continue;
        seen.add(key);
        locations.push({ uri: resolved.model.uri, range });
      }
      return locations;
    } catch {
      return [];
    }
  },
};

let disposables: monaco.IDisposable[] = [];

export function installIdeVueRefactor() {
  if (disposables.length) return;
  disposables = [
    monaco.languages.registerRenameProvider('vue', renameProvider),
    monaco.languages.registerReferenceProvider('vue', referenceProvider),
  ];
}

export function uninstallIdeVueRefactor() {
  for (const item of disposables) item.dispose();
  disposables = [];
}
