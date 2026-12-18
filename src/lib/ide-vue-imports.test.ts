import { describe, expect, it } from 'vitest';

import {
  buildAddImportEdit,
  combineBlockEdits,
  exportsNamed,
  findUnusedImportFixes,
  parseScriptImports,
  relativeImportSpecifier,
} from './ide-vue-imports';

describe('parseScriptImports', () => {
  it('parses default / named / namespace / type / side-effect imports', () => {
    const script = [
      "import Foo from './Foo.vue';",
      "import { ref, computed as comp, type Ref } from 'vue'",
      'import * as utils from "./utils"',
      "import type { Props } from './types'",
      "import './style.css'",
      "// import { fake } from 'nope'",
      'const s = "import x from \'y\'"',
    ].join('\n');
    const imports = parseScriptImports(script);
    expect(imports.map((item) => item.source)).toEqual([
      './Foo.vue',
      'vue',
      './utils',
      './types',
      './style.css',
    ]);
    expect(imports[0]!.bindings.map((b) => [b.kind, b.name])).toEqual([
      ['default', 'Foo'],
    ]);
    expect(
      imports[1]!.bindings.map((b) => [b.kind, b.name, b.imported]),
    ).toEqual([
      ['named', 'ref', 'ref'],
      ['named', 'comp', 'computed'],
      ['named', 'Ref', 'Ref'],
    ]);
    expect(imports[2]!.bindings.map((b) => [b.kind, b.name])).toEqual([
      ['namespace', 'utils'],
    ]);
    expect(imports[3]!.bindings.map((b) => [b.kind, b.name])).toEqual([
      ['named', 'Props'],
    ]);
    expect(imports[4]!.sideEffect).toBe(true);
    expect(imports[4]!.bindings).toEqual([]);
  });

  it('handles multiline named imports', () => {
    const script = [
      'import {',
      '  ref,',
      '  computed,',
      "} from 'vue'",
      'const a = ref(1)',
    ].join('\n');
    const imports = parseScriptImports(script);
    expect(imports).toHaveLength(1);
    expect(imports[0]!.source).toBe('vue');
    expect(imports[0]!.bindings.map((b) => b.name)).toEqual([
      'ref',
      'computed',
    ]);
  });
});

describe('findUnusedImportFixes', () => {
  it('removes single unused specifier from named import clause', () => {
    const sfc = [
      '<template><div>{{ count }}</div></template>',
      '<script setup lang="ts">',
      "import { ref, computed } from 'vue'",
      'const count = ref(1)',
      '</script>',
    ].join('\n');
    const blockStart = sfc.indexOf('import { ref');
    const blockEnd = sfc.indexOf('</script>');
    const blockText = sfc.slice(blockStart, blockEnd);
    const fixes = findUnusedImportFixes(sfc, blockStart, blockText);
    expect(fixes).toHaveLength(1);
    expect(fixes[0]!.names).toEqual(['computed']);
    expect(blockText.slice(fixes[0]!.edit.start, fixes[0]!.edit.end)).toBe(
      '{ ref, computed }',
    );
    expect(fixes[0]!.edit.newText).toBe('{ ref }');
  });

  it('removes entire import line when all bindings unused, but keeps template-used components', () => {
    const sfc = [
      '<template>',
      '  <Foo />',
      '  <span>{{ count }}</span>',
      '</template>',
      '<script setup>',
      "import Foo from './Foo.vue'",
      "import { ref } from 'vue'",
      "import Bar from './Bar.vue'",
      'const count = 1',
      '</script>',
    ].join('\n');
    const blockStart = sfc.indexOf('import Foo');
    const blockEnd = sfc.indexOf('</script>');
    const blockText = sfc.slice(blockStart, blockEnd);
    const fixes = findUnusedImportFixes(sfc, blockStart, blockText);
    expect(fixes.map((fix) => fix.names)).toEqual([['ref'], ['Bar']]);
    expect(fixes[1]!.edit.newText).toBe('');
    const after = combineBlockEdits(
      blockText,
      fixes.map((fix) => fix.edit),
    );
    expect(after).not.toBeNull();
    expect(after!.newText).not.toContain("import Bar from './Bar.vue'");
    expect(after!.newText).not.toContain("import { ref } from 'vue'");
    expect(after!.newText).toContain("import Foo from './Foo.vue'");
  });

  it('rebuilds mixed default + named clause preserving raw aliases', () => {
    const sfc = [
      '<script setup lang="ts">',
      "import Foo, { ref as r, type Ref } from 'pkg'",
      'const x = r(1)',
      '</script>',
    ].join('\n');
    const blockStart = sfc.indexOf('import Foo');
    const blockEnd = sfc.indexOf('</script>');
    const blockText = sfc.slice(blockStart, blockEnd);
    const fixes = findUnusedImportFixes(sfc, blockStart, blockText);
    expect(fixes).toHaveLength(1);
    expect(fixes[0]!.names).toEqual(['Foo', 'Ref']);
    expect(fixes[0]!.edit.newText).toBe('{ ref as r }');
  });
});

describe('buildAddImportEdit', () => {
  it('inserts after last import with same indent', () => {
    const blockText = [
      '',
      "  import { ref } from 'vue'",
      '  const a = ref(1)',
      '',
    ].join('\n');
    const imports = parseScriptImports(blockText);
    const edit = buildAddImportEdit(blockText, imports, 'Foo', '../Foo.vue');
    expect(edit.newText).toBe("\n  import { Foo } from '../Foo.vue';");
    expect(edit.start).toBe(blockText.indexOf("'vue'") + "'vue'".length);
  });

  it('inserts at top when there is no import', () => {
    const blockText = '\nconst a = 1\n';
    const edit = buildAddImportEdit(blockText, [], 'Foo', './Foo.vue');
    expect(edit.start).toBe(1);
    expect(edit.newText).toBe("import { Foo } from './Foo.vue';\n");
  });
});

describe('relativeImportSpecifier', () => {
  it('computes relative paths and strips code extensions', () => {
    expect(
      relativeImportSpecifier(
        '/proj/src/views/A.vue',
        '/proj/src/components/B.vue',
      ),
    ).toBe('../components/B.vue');
    expect(
      relativeImportSpecifier('/proj/src/App.vue', '/proj/src/utils/date.ts'),
    ).toBe('./utils/date');
    expect(
      relativeImportSpecifier('/proj/src/App.vue', '/proj/src/index.ts'),
    ).toBe('.');
    expect(
      relativeImportSpecifier('C:\\proj\\src\\App.vue', 'C:/proj/lib/x.js'),
    ).toBe('../lib/x');
  });
});

describe('exportsNamed', () => {
  it('detects declaration and list exports', () => {
    expect(exportsNamed('export function useFoo() {}', 'useFoo')).toBe(true);
    expect(exportsNamed('export const foo = 1', 'foo')).toBe(true);
    expect(exportsNamed('export interface Foo {}', 'Foo')).toBe(true);
    expect(exportsNamed('const a = 1\nexport { a as b }', 'b')).toBe(true);
    expect(exportsNamed('export function other() {}', 'useFoo')).toBe(false);
  });
});
