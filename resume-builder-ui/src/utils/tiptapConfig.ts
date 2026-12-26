/**
 * TipTap editor configuration and markdown conversion utilities
 */

import { Extension, InputRule, PasteRule } from '@tiptap/core';
import { Link } from '@tiptap/extension-link';
import { Placeholder } from '@tiptap/extension-placeholder';
import { Text } from '@tiptap/extension-text';
import { Document } from '@tiptap/extension-document';
import { Paragraph } from '@tiptap/extension-paragraph';
import { HardBreak } from '@tiptap/extension-hard-break';
import { Bold } from '@tiptap/extension-bold';
import { Italic } from '@tiptap/extension-italic';
import { Underline } from '@tiptap/extension-underline';
import { Strike } from '@tiptap/extension-strike';

/**
 * Same rule as the backend's markdown_links (resume_generator.py): http(s)/mailto pass,
 * scheme-less gets https://, any other scheme (javascript:, data:, file:) is refused.
 */
export const safeLinkHref = (url: string): string | null => {
  const trimmed = url.trim();
  if (/^(https?|mailto):/i.test(trimmed)) return trimmed;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return null;
  return `https://${trimmed}`;
};

/** Replace a typed/pasted `[text](url)` with `text` carrying a link mark. */
const applyMarkdownLink = ({ state, range, match }: Parameters<InputRule['handler']>[0]) => {
  const href = safeLinkHref(match[2]);
  if (!href) return; // leave the text literal (null would cancel the other links in a paste)
  const marks = state.doc.resolve(range.from).marks().filter((m) => m.type.name !== 'link');
  const link = state.schema.marks.link.create({ href });
  state.tr.replaceWith(range.from, range.to, state.schema.text(match[1], [...marks, link]));
  state.tr.removeStoredMark(state.schema.marks.link); // what's typed next is not part of the link
};

// Live markdown links: `[text](url)` becomes a link as soon as `)` is typed, or on paste.
const markdownLinks = Extension.create({
  name: 'markdownLinks',
  addInputRules() {
    return [new InputRule({ find: /\[([^\]]+)\]\(([^)\s]+)\)$/, handler: applyMarkdownLink })];
  },
  addPasteRules() {
    return [new PasteRule({ find: /\[([^\]]+)\]\(([^)\s]+)\)/g, handler: applyMarkdownLink })];
  },
});

/**
 * Get TipTap extensions for single-line input (no line breaks)
 */
export const getSingleLineExtensions = (placeholder: string = '') => {
  return [
    Document,
    Paragraph,
    Text,
    Bold,
    Italic,
    Underline,
    Strike,
    Link.configure({
      openOnClick: false, // We handle click ourselves for double-click edit
      HTMLAttributes: {
        class: 'text-accent-text hover:text-ink underline underline-offset-2 cursor-pointer',
      },
    }),
    markdownLinks,
    Placeholder.configure({
      placeholder,
    }),
    // Prevent Enter key for single-line input
    Extension.create({
      name: 'customShortcuts',
      addKeyboardShortcuts() {
        return {
          Enter: () => true,
        };
      },
    }),
  ];
};

/**
 * Get TipTap extensions for multi-line input (allows line breaks)
 */
export const getMultiLineExtensions = (placeholder: string = '') => {
  return [
    Document,
    Paragraph,
    Text,
    HardBreak,
    Bold,
    Italic,
    Underline,
    Strike,
    Link.configure({
      openOnClick: false,
      HTMLAttributes: {
        class: 'text-accent-text hover:text-ink underline underline-offset-2 cursor-pointer',
      },
    }),
    markdownLinks,
    Placeholder.configure({
      placeholder,
    }),
  ];
};

const ENTITIES: Record<string, string> = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': '\u00a0',
};

/** Decode the entities TipTap emits. `&amp;` goes last so `&amp;lt;` becomes `&lt;`, not `<`. */
const decodeEntities = (text: string): string =>
  text.replace(/&(?:lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity]).replace(/&amp;/g, '&');

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Convert markdown text to HTML for TipTap
 * Handles links, bold, italic, underline, and strikethrough
 */
export const markdownToHtml = (markdown: string): string => {
  if (!markdown) return '';

  // Text is plain, so a typed "<b>" stays literal. Decoding first also repairs
  // values saved with entities (legacy "&amp;") instead of double-escaping them.
  let html = escapeHtml(decodeEntities(markdown));

  // Convert markdown links to HTML
  html = html.replace(
    /\[([^\]]+)\]\(([^\)]+)\)/g,
    '<a href="$2">$1</a>'
  );

  // Set addresses aside: the rules below would turn x.com/a_b_c into x.com/a<em>b</em>c
  const hrefs: string[] = [];
  html = html.replace(/href="[^"]*"/g, (href) => `\u0000${hrefs.push(href) - 1}\u0000`);

  // "_" and "++" only open formatting at the start of a word, so snake_case and
  // C++ stay as typed. Mirrors utils/markdown.py. No lookbehind: older Safari can't parse it.
  // Convert bold (** or __) - must come before italic
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(^|[^\p{L}\p{N}_])__(?=\S)(.+?)__(?![\p{L}\p{N}_])/gu, '$1<strong>$2</strong>');

  // Convert italic (* or _) - after bold
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
  html = html.replace(/(^|[^\p{L}\p{N}_])_(?=\S)(.+?)_(?![\p{L}\p{N}_])/gu, '$1<em>$2</em>');

  // Convert strikethrough (~~)
  html = html.replace(/~~(.+?)~~/g, '<s>$1</s>');

  // Convert underline (++) - custom syntax
  html = html.replace(/(^|[^\p{L}\p{N}_+])\+\+(?=\S)(.+?)\+\+(?!\+)/gu, '$1<u>$2</u>');

  html = html.replace(/\u0000(\d+)\u0000/g, (_, i) => hrefs[Number(i)]);

  // Convert line breaks to <br> for multi-line
  return html.replace(/\n/g, '<br>');
};

/**
 * Convert TipTap HTML to markdown
 * Handles links, bold, italic, underline, and strikethrough
 */
export const htmlToMarkdown = (html: string): string => {
  if (!html) return '';

  // Remove paragraph tags and convert <br> to newlines first
  // This must happen before the main conversion loop so that [^<>]* pattern
  // can match content spanning multiple lines
  let markdown = html.replace(/<p>/g, '').replace(/<\/p>/g, '\n');
  markdown = markdown.replace(/<br\s*\/?>/g, '\n');

  // Process HTML tags iteratively from innermost to outermost
  // This handles nested tags like <strong><em>text</em></strong>
  let prevMarkdown = '';
  let iterations = 0;
  const MAX_ITERATIONS = 10; // Safety limit for deeply nested tags

  while (prevMarkdown !== markdown && iterations < MAX_ITERATIONS) {
    prevMarkdown = markdown;
    iterations++;

    // Convert HTML links to markdown - handle complex anchor tags with multiple attributes
    // Use [^<>]* to match only innermost links (no nested tags in link text)
    markdown = markdown.replace(
      /<a\s+[^>]*href="([^"]+)"[^>]*>([^<>]*)<\/a>/g,
      '[$2]($1)'
    );

    // Convert bold (<strong> or <b>) to markdown
    // Use [^<>]* to match only innermost bold tags
    markdown = markdown.replace(/<strong>([^<>]*)<\/strong>/g, '**$1**');
    markdown = markdown.replace(/<b>([^<>]*)<\/b>/g, '**$1**');

    // Convert italic (<em> or <i>) to markdown
    markdown = markdown.replace(/<em>([^<>]*)<\/em>/g, '*$1*');
    markdown = markdown.replace(/<i>([^<>]*)<\/i>/g, '*$1*');

    // Convert strikethrough (<s> or <del>)
    markdown = markdown.replace(/<s>([^<>]*)<\/s>/g, '~~$1~~');
    markdown = markdown.replace(/<del>([^<>]*)<\/del>/g, '~~$1~~');

    // Convert underline (<u>) - custom syntax
    markdown = markdown.replace(/<u>(\s*)([^<>]*)<\/u>/g, '$1++$2++');
  }

  // Clean up extra whitespace
  markdown = markdown.trim();

  // Remove trailing newlines
  markdown = markdown.replace(/\n+$/, '');

  // Store plain text, not HTML entities
  return decodeEntities(markdown);
};

/**
 * Extract link from TipTap editor at a specific position
 * Used for double-click link editing
 */
export const getLinkAtPosition = (editor: any, pos: number): { text: string; url: string } | null => {
  const { state } = editor;
  const { doc } = state;

  try {
    const resolvedPos = doc.resolve(pos);
    const node = resolvedPos.parent;

    // Check if we're in a text node
    if (node && node.type.name === 'paragraph') {
      let linkNode = null;
      let linkText = '';
      let linkUrl = '';

      // Find the link mark in the current position
      node.forEach((child: any, offset: number) => {
        const childStart = resolvedPos.start() + offset;
        const childEnd = childStart + child.nodeSize;

        if (pos >= childStart && pos <= childEnd) {
          const marks = child.marks || [];
          const linkMark = marks.find((mark: any) => mark.type.name === 'link');

          if (linkMark && child.text) {
            linkNode = child;
            linkText = child.text;
            linkUrl = linkMark.attrs.href;
          }
        }
      });

      if (linkNode && linkUrl) {
        return { text: linkText, url: linkUrl };
      }
    }
  } catch (error) {
    console.error('Error extracting link:', error);
  }

  return null;
};
