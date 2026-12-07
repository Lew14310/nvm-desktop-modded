// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import {
  elementToMarkdown,
  htmlToMarkdown,
  looksLikeHtml,
  normalizeMarkdown,
} from './html-to-markdown';

describe('htmlToMarkdown', () => {
  it('标题按层级输出井号', () => {
    expect(htmlToMarkdown('<h1>一</h1><h3>三</h3>')).toBe('# 一\n\n### 三');
  });

  it('段落之间空一行', () => {
    expect(htmlToMarkdown('<p>第一段</p><p>第二段</p>')).toBe(
      '第一段\n\n第二段',
    );
  });

  it('行内标签转成对应的 markdown 记号', () => {
    expect(
      htmlToMarkdown(
        '<p><strong>粗</strong><em>斜</em><del>删</del><code>x</code></p>',
      ),
    ).toBe('**粗***斜*~~删~~`x`');
  });

  it('链接与图片带上地址', () => {
    expect(htmlToMarkdown('<a href="https://a.com">点这里</a>')).toBe(
      '[点这里](https://a.com)',
    );
    expect(htmlToMarkdown('<img src="a.png" alt="图">')).toBe('![图](a.png)');
  });

  it('href 为 javascript: 时只保留文字', () => {
    expect(htmlToMarkdown('<a href="javascript:void(0)">按钮</a>')).toBe(
      '按钮',
    );
  });

  it('代码块保留语言标记与原始空白', () => {
    const html =
      '<pre><code class="language-js">const a = 1;\n  const b = 2;</code></pre>';
    expect(htmlToMarkdown(html)).toBe(
      '```js\nconst a = 1;\n  const b = 2;\n```',
    );
  });

  it('代码里的反引号会加长围栏', () => {
    expect(htmlToMarkdown('<code>a`b</code>')).toBe('``a`b``');
  });

  it('引用逐行加 >', () => {
    expect(
      htmlToMarkdown('<blockquote><p>第一行</p><p>第二行</p></blockquote>'),
    ).toBe('> 第一行\n>\n> 第二行');
  });

  it('无序与有序列表', () => {
    expect(htmlToMarkdown('<ul><li>甲</li><li>乙</li></ul>')).toBe(
      '- 甲\n- 乙',
    );
    expect(htmlToMarkdown('<ol><li>甲</li><li>乙</li></ol>')).toBe(
      '1. 甲\n2. 乙',
    );
  });

  it('嵌套列表按层级缩进', () => {
    const html = '<ul><li>外<ul><li>内</li></ul></li></ul>';
    expect(htmlToMarkdown(html)).toBe('- 外\n  - 内');
  });

  it('表格转成 GFM 表格并补齐列数', () => {
    const html = `<table>
      <thead><tr><th>名</th><th>值</th></tr></thead>
      <tbody><tr><td>a</td><td>1</td></tr><tr><td>只有一格</td></tr></tbody>
    </table>`;
    expect(htmlToMarkdown(html)).toBe(
      '| 名 | 值 |\n| --- | --- |\n| a | 1 |\n| 只有一格 |   |',
    );
  });

  it('分割线', () => {
    expect(htmlToMarkdown('<hr>')).toBe('---');
  });

  it('dl 用加粗词条 + 冒号释义', () => {
    expect(htmlToMarkdown('<dl><dt>键</dt><dd>值</dd></dl>')).toBe(
      '**键**\n: 值',
    );
  });

  it('script / style 不产生内容', () => {
    expect(
      htmlToMarkdown(
        '<div>文字<script>var a=1;</script><style>.a{}</style></div>',
      ),
    ).toBe('文字');
  });

  it('容错：未闭合标签也能转', () => {
    expect(htmlToMarkdown('<p>未闭合<strong>加粗')).toBe('未闭合**加粗**');
  });

  it('空白折叠成单个空格', () => {
    expect(htmlToMarkdown('<p>a\n\n   b</p>')).toBe('a b');
  });

  it('空输入返回空串', () => {
    expect(htmlToMarkdown('   ')).toBe('');
  });

  it('连续三个以上空行压成两个', () => {
    expect(
      htmlToMarkdown('<p>a</p><div><br><br><br></div><p>b</p>'),
    ).not.toContain('\n\n\n');
  });
});

describe('elementToMarkdown', () => {
  it('能直接吃一个已有 DOM 节点', () => {
    const host = document.createElement('div');
    host.innerHTML = '<h2>标题</h2><p>正文</p>';
    expect(elementToMarkdown(host)).toBe('## 标题\n\n正文');
  });
});

describe('looksLikeHtml', () => {
  it('认得出标签', () => {
    expect(looksLikeHtml('<div>x</div>')).toBe(true);
    expect(looksLikeHtml('a < b')).toBe(false);
    expect(looksLikeHtml('纯文本')).toBe(false);
  });
});

describe('normalizeMarkdown', () => {
  it('去行尾空白并压掉多余空行', () => {
    expect(normalizeMarkdown('a\n\n\n\nb  ')).toBe('a\n\nb\n');
  });

  it('行尾三个空格也算硬换行，只留两个', () => {
    expect(normalizeMarkdown('a   \nb')).toBe('a  \nb\n');
  });

  it('保留硬换行的两个空格', () => {
    expect(normalizeMarkdown('a  \nb')).toBe('a  \nb\n');
  });

  it('统一换行符并补结尾换行', () => {
    expect(normalizeMarkdown('a\r\nb')).toBe('a\nb\n');
  });
});
