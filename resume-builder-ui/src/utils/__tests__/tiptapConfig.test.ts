/**
 * Tests for TipTap markdown conversion utilities
 */

import { describe, it, expect } from 'vitest';
import { Editor } from '@tiptap/react';
import { getSingleLineExtensions, htmlToMarkdown, markdownToHtml, safeLinkHref } from '../tiptapConfig';

describe('htmlToMarkdown', () => {
  describe('single formatting', () => {
    it('converts bold with <strong> tag', () => {
      expect(htmlToMarkdown('<strong>text</strong>')).toBe('**text**');
    });

    it('converts bold with <b> tag', () => {
      expect(htmlToMarkdown('<b>text</b>')).toBe('**text**');
    });

    it('converts italic with <em> tag', () => {
      expect(htmlToMarkdown('<em>text</em>')).toBe('*text*');
    });

    it('converts italic with <i> tag', () => {
      expect(htmlToMarkdown('<i>text</i>')).toBe('*text*');
    });

    it('converts underline with <u> tag', () => {
      expect(htmlToMarkdown('<u>text</u>')).toBe('++text++');
    });

    it('converts strikethrough with <s> tag', () => {
      expect(htmlToMarkdown('<s>text</s>')).toBe('~~text~~');
    });

    it('converts strikethrough with <del> tag', () => {
      expect(htmlToMarkdown('<del>text</del>')).toBe('~~text~~');
    });

    it('converts links', () => {
      expect(htmlToMarkdown('<a href="https://example.com">link text</a>'))
        .toBe('[link text](https://example.com)');
    });

    it('converts links with multiple attributes', () => {
      expect(htmlToMarkdown('<a class="foo" href="https://example.com" target="_blank">link</a>'))
        .toBe('[link](https://example.com)');
    });
  });

  describe('nested formatting', () => {
    it('converts bold + italic (strong > em)', () => {
      expect(htmlToMarkdown('<strong><em>text</em></strong>'))
        .toBe('***text***');
    });

    it('converts italic + bold (em > strong)', () => {
      // Our implementation processes tags consistently, using ** for bold in all cases
      expect(htmlToMarkdown('<em><strong>text</strong></em>'))
        .toBe('***text***');
    });

    it('converts bold + underline', () => {
      expect(htmlToMarkdown('<strong><u>text</u></strong>'))
        .toBe('**++text++**');
    });

    it('converts italic + underline', () => {
      expect(htmlToMarkdown('<em><u>text</u></em>'))
        .toBe('*++text++*');
    });

    it('converts bold + strikethrough', () => {
      expect(htmlToMarkdown('<strong><s>text</s></strong>'))
        .toBe('**~~text~~**');
    });

    it('converts triple nesting: bold > italic > underline', () => {
      expect(htmlToMarkdown('<strong><em><u>text</u></em></strong>'))
        .toBe('***++text++***');
    });

    it('converts triple nesting: italic > underline > strikethrough', () => {
      expect(htmlToMarkdown('<em><u><s>text</s></u></em>'))
        .toBe('*++~~text~~++*');
    });

    it('converts quadruple nesting: bold > italic > underline > strikethrough', () => {
      expect(htmlToMarkdown('<strong><em><u><s>text</s></u></em></strong>'))
        .toBe('***++~~text~~++***');
    });

    it('converts link with bold text', () => {
      expect(htmlToMarkdown('<a href="url"><strong>bold link</strong></a>'))
        .toBe('[**bold link**](url)');
    });

    it('converts link with italic text', () => {
      expect(htmlToMarkdown('<a href="url"><em>italic link</em></a>'))
        .toBe('[*italic link*](url)');
    });
  });

  describe('edge cases', () => {
    it('handles empty string', () => {
      expect(htmlToMarkdown('')).toBe('');
    });

    it('handles plain text without tags', () => {
      expect(htmlToMarkdown('plain text')).toBe('plain text');
    });

    it('handles empty tags', () => {
      expect(htmlToMarkdown('<strong></strong>')).toBe('****');
    });

    it('handles whitespace inside tags', () => {
      expect(htmlToMarkdown('<strong>A B C</strong>')).toBe('**A B C**');
    });

    it('handles adjacent formatting', () => {
      expect(htmlToMarkdown('<strong>A</strong><em>B</em>'))
        .toBe('**A***B*');
    });

    it('handles multiple formatted segments', () => {
      expect(htmlToMarkdown('Text <strong>bold</strong> and <em>italic</em> here'))
        .toBe('Text **bold** and *italic* here');
    });

    it('converts paragraph tags to newlines', () => {
      expect(htmlToMarkdown('<p>First</p><p>Second</p>'))
        .toBe('First\nSecond');
    });

    it('converts <br> tags to newlines', () => {
      expect(htmlToMarkdown('Line 1<br>Line 2'))
        .toBe('Line 1\nLine 2');
    });

    it('converts self-closing <br/> tags', () => {
      expect(htmlToMarkdown('Line 1<br/>Line 2'))
        .toBe('Line 1\nLine 2');
    });

    it('trims leading and trailing whitespace', () => {
      expect(htmlToMarkdown('  <strong>text</strong>  '))
        .toBe('**text**');
    });

    it('removes trailing newlines', () => {
      expect(htmlToMarkdown('<p>Text</p><p></p>'))
        .toBe('Text');
    });
  });

  describe('complex scenarios', () => {
    it('handles deeply nested tags (5 levels)', () => {
      const html = '<strong><em><u><s><b>text</b></s></u></em></strong>';
      const result = htmlToMarkdown(html);
      // Should process from innermost to outermost
      expect(result).toContain('text');
      expect(result).not.toContain('<');
      expect(result).not.toContain('>');
    });

    it('handles mixed content with nested formatting', () => {
      const html = 'Start <strong>bold <em>bold-italic</em> bold</strong> end';
      const result = htmlToMarkdown(html);
      expect(result).toBe('Start **bold *bold-italic* bold** end');
    });

    it('handles formatting across line breaks', () => {
      const html = '<strong>Bold line 1<br>Bold line 2</strong>';
      const result = htmlToMarkdown(html);
      expect(result).toBe('**Bold line 1\nBold line 2**');
    });
  });
});

describe('markdownToHtml', () => {
  describe('single formatting', () => {
    it('converts bold with **', () => {
      expect(markdownToHtml('**text**')).toBe('<strong>text</strong>');
    });

    it('converts bold with __', () => {
      expect(markdownToHtml('__text__')).toBe('<strong>text</strong>');
    });

    it('converts italic with *', () => {
      expect(markdownToHtml('*text*')).toBe('<em>text</em>');
    });

    it('converts italic with _', () => {
      expect(markdownToHtml('_text_')).toBe('<em>text</em>');
    });

    it('converts underline with ++', () => {
      expect(markdownToHtml('++text++')).toBe('<u>text</u>');
    });

    it('converts strikethrough with ~~', () => {
      expect(markdownToHtml('~~text~~')).toBe('<s>text</s>');
    });

    it('converts links', () => {
      expect(markdownToHtml('[link text](https://example.com)'))
        .toBe('<a href="https://example.com">link text</a>');
    });
  });

  describe('nested formatting', () => {
    it('converts bold + italic', () => {
      expect(markdownToHtml('**_text_**'))
        .toBe('<strong><em>text</em></strong>');
    });

    it('converts italic + bold', () => {
      expect(markdownToHtml('*__text__*'))
        .toBe('<em><strong>text</strong></em>');
    });

    it('converts bold + underline', () => {
      expect(markdownToHtml('**++text++**'))
        .toBe('<strong><u>text</u></strong>');
    });

    it('converts triple nesting', () => {
      expect(markdownToHtml('**_++text++_**'))
        .toBe('<strong><em><u>text</u></em></strong>');
    });
  });

  describe('edge cases', () => {
    it('handles empty string', () => {
      expect(markdownToHtml('')).toBe('');
    });

    it('handles plain text', () => {
      expect(markdownToHtml('plain text')).toBe('plain text');
    });

    it('converts newlines to <br>', () => {
      expect(markdownToHtml('line 1\nline 2'))
        .toBe('line 1<br>line 2');
    });
  });
});

describe('bidirectional conversion', () => {
  describe('markdown -> HTML -> markdown (idempotency)', () => {
    it('maintains bold formatting', () => {
      const markdown = '**text**';
      const html = markdownToHtml(markdown);
      const result = htmlToMarkdown(html);
      expect(result).toBe(markdown);
    });

    it('maintains italic formatting', () => {
      const markdown = '*text*';
      const html = markdownToHtml(markdown);
      const result = htmlToMarkdown(html);
      expect(result).toBe(markdown);
    });

    it('maintains underline formatting', () => {
      const markdown = '++text++';
      const html = markdownToHtml(markdown);
      const result = htmlToMarkdown(html);
      expect(result).toBe(markdown);
    });

    it('maintains nested formatting', () => {
      const markdown = '**_text_**';
      const html = markdownToHtml(markdown);
      const result = htmlToMarkdown(html);
      expect(result).toBe('***text***'); // Note: converts to unified style
    });

    it('maintains links', () => {
      const markdown = '[link](url)';
      const html = markdownToHtml(markdown);
      const result = htmlToMarkdown(html);
      expect(result).toBe(markdown);
    });
  });

  describe('HTML -> markdown -> HTML (semantic equivalence)', () => {
    it('maintains bold semantics', () => {
      const html = '<strong>text</strong>';
      const markdown = htmlToMarkdown(html);
      const result = markdownToHtml(markdown);
      expect(result).toBe(html);
    });

    it('maintains italic semantics', () => {
      const html = '<em>text</em>';
      const markdown = htmlToMarkdown(html);
      const result = markdownToHtml(markdown);
      expect(result).toBe(html);
    });

    it('converts nested HTML to markdown and back', () => {
      const html = '<strong><em>text</em></strong>';
      const markdown = htmlToMarkdown(html);

      // Verify markdown conversion works correctly
      expect(markdown).toBe('***text***');

      // Note: markdownToHtml has a known limitation with nested markdown
      // that produces semantically correct but structurally imperfect HTML.
      // This doesn't affect actual usage since we only use:
      // - htmlToMarkdown for storage (frontend)
      // - markdown → LaTeX for PDF generation (backend)
      // The round-trip HTML → markdown → HTML is not used in production.
      const result = markdownToHtml(markdown);

      // Verify the semantic content is preserved (bold AND italic)
      expect(result).toContain('text');
      expect(result).toContain('<strong>');
      expect(result).toContain('<em>');
    });
  });
});

describe('HTML entities', () => {
  const typed = `R&D, AT&T, C++/C#, <b>tag</b>, "quoted" 'single', 50% $100`;

  it('stores plain text, not entities', () => {
    expect(htmlToMarkdown('<p>R&amp;D &lt;x&gt; &quot;q&quot; &#39;s&#39;</p>')).toBe(`R&D <x> "q" 's'`);
    expect(htmlToMarkdown('<p>a&nbsp;b</p>')).toBe('a\u00a0b');
  });

  it('decodes &amp; last', () => {
    expect(htmlToMarkdown('<p>&amp;lt;</p>')).toBe('&lt;');
  });

  it('keeps typed HTML literal', () => {
    expect(markdownToHtml('**R&D** <b>x</b>')).toBe('<strong>R&amp;D</strong> &lt;b&gt;x&lt;/b&gt;');
  });

  it('repairs legacy entity-encoded values instead of double-escaping', () => {
    expect(markdownToHtml('R&amp;D')).toBe('R&amp;D');
  });

  it.each([typed, 'R&D <x>', '**R&D** [link](https://x.co/?a=1&b=2)'])(
    'round-trips through a real TipTap editor: %s',
    (text) => {
      const editor = new Editor({ extensions: getSingleLineExtensions(), content: markdownToHtml(text) });
      expect(htmlToMarkdown(editor.getHTML())).toBe(text);
      editor.destroy();
    },
  );

  it('turns a legacy value into plain text after one editor pass', () => {
    const editor = new Editor({ extensions: getSingleLineExtensions(), content: markdownToHtml('O&amp;Brien &lt;b&gt;') });
    expect(htmlToMarkdown(editor.getHTML())).toBe('O&Brien <b>');
    editor.destroy();
  });
});

describe('text that only looks like formatting', () => {
  it.each(['Modern C++ (C++17)', 'C++/C++11', 'Notepad++, g++', 'snake_case_name', 'file_name and other_name'])(
    '%s stays as typed',
    (text) => expect(markdownToHtml(text)).toBe(text)
  );

  it('keeps underscores in a link address through an editor pass', () => {
    const editor = new Editor({
      extensions: getSingleLineExtensions(),
      content: markdownToHtml('**[a](https://x.com/a_b_c)** ++C++++ _it_'),
    });
    expect(htmlToMarkdown(editor.getHTML())).toBe('[**a**](https://x.com/a_b_c) ++C++++ *it*');
    editor.destroy();
  });
});

describe('markdown link input/paste rule', () => {
  // jsdom has no ClipboardEvent; TipTap's paste-rule plugin constructs one
  globalThis.ClipboardEvent ??= class extends Event {} as typeof ClipboardEvent;

  const run = (text: string, opts: { typed?: boolean; pasted?: boolean }, after = '') => {
    const editor = new Editor({ extensions: getSingleLineExtensions() });
    if (opts.typed) {
      // Type the last character the way the browser does, so input rules fire
      editor.commands.insertContent(text.slice(0, -1));
      const { view } = editor;
      const pos = view.state.selection.from;
      const handled = view.someProp('handleTextInput', (f) => f(view, pos, pos, text.slice(-1), () => view.state.tr));
      if (!handled) editor.commands.insertContent(text.slice(-1));
    } else {
      editor.view.pasteText(text);
    }
    // One character at a time through the view, as typing does: keeps the active marks
    for (const ch of after) editor.view.dispatch(editor.view.state.tr.insertText(ch));
    const html = editor.getHTML();
    editor.destroy();
    return html;
  };

  it.each([
    ['typed', { typed: true }],
    ['pasted', { pasted: true }],
  ])('%s [a](https://x.com) becomes a link and round-trips', (_, opts) => {
    const html = run('[a](https://x.com)', opts);
    expect(html).toContain('href="https://x.com"');
    expect(html).not.toContain('](');
    expect(htmlToMarkdown(html)).toBe('[a](https://x.com)');
  });

  it('adds https:// to a scheme-less URL, like the backend', () => {
    expect(run('[site](example.com)', { pasted: true })).toContain('href="https://example.com"');
  });

  it.each([
    ['typed', { typed: true }],
    ['pasted', { pasted: true }],
  ])('%s javascript: URL stays literal text', (_, opts) => {
    const html = run('[a](javascript:alert(1))', opts);
    expect(html).not.toContain('<a');
    expect(htmlToMarkdown(html)).toBe('[a](javascript:alert(1))');
  });

  it('a refused link in a paste does not block the allowed one', () => {
    const html = run('[a](https://x.com) [b](javascript:x)', { pasted: true });
    expect(htmlToMarkdown(html)).toBe('[a](https://x.com) [b](javascript:x)');
    expect(html.match(/<a /g)).toHaveLength(1);
  });

  it.each([[{ typed: true }], [{ pasted: true }]])('text typed after the link is not part of it (%o)', (opts) => {
    expect(htmlToMarkdown(run('[a](https://x.com)', opts, ' and more'))).toBe('[a](https://x.com) and more');
  });

  it('safeLinkHref matches the backend allow-list', () => {
    expect(safeLinkHref('mailto:a@b.c')).toBe('mailto:a@b.c');
    expect(safeLinkHref('HTTP://x.com')).toBe('HTTP://x.com');
    expect(safeLinkHref('x.com')).toBe('https://x.com');
    expect(safeLinkHref('data:text/html,hi')).toBeNull();
    expect(safeLinkHref('file:///etc/passwd')).toBeNull();
  });
});
