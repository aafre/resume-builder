/** Moves the words of a line from their old places to their new ones. Purely visual. */

const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
const DURATION = 520;

interface Word {
  text: string;
  key: string;
  x: number;
  y: number;
}

const editorOf = (line: HTMLElement) => line.querySelector<HTMLElement>('.ProseMirror');

export function readWords(line: HTMLElement): Word[] {
  const editor = editorOf(line);
  if (!editor) return [];
  const origin = line.getBoundingClientRect();
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  const found: Word[] = [];
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (const match of node.textContent!.matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const box = range.getBoundingClientRect();
      const key = match[0].toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      found.push({ text: match[0], key, x: box.left - origin.left, y: box.top - origin.top });
    }
  }
  return found;
}

/** `line` must be positioned. Text stays readable to assistive tech throughout. */
export function morphWords(line: HTMLElement, before: Word[], delay = 0): void {
  const editor = editorOf(line);
  const after = readWords(line);
  if (!editor || !after.length || !editor.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const style = getComputedStyle(editor);
  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = `position:absolute;inset:0;pointer-events:none;z-index:1;font:${style.font};letter-spacing:${style.letterSpacing};color:${style.color}`;
  const timing = { duration: DURATION, delay, easing: EASE, fill: 'both' as const };

  const place = (word: Word, frames: Keyframe[]) => {
    const span = document.createElement('span');
    span.textContent = word.text;
    span.style.cssText = `position:absolute;white-space:pre;border-radius:3px;left:${word.x}px;top:${word.y}px`;
    layer.append(span);
    return span.animate(frames, timing);
  };

  const spare = [...before];
  const moves = after.map((word) => {
    const at = spare.findIndex((old) => old.key === word.key);
    if (at < 0) {
      return place(word, [
        { opacity: 0, filter: 'blur(5px)', backgroundColor: 'rgba(0, 212, 126, 0.35)' },
        { opacity: 1, filter: 'blur(0)', backgroundColor: 'rgba(0, 212, 126, 0.25)', offset: 0.6 },
        { opacity: 1, filter: 'blur(0)', backgroundColor: 'rgba(0, 212, 126, 0)' },
      ]);
    }
    const [old] = spare.splice(at, 1);
    return place(word, [{ transform: `translate(${old.x - word.x}px, ${old.y - word.y}px)` }, { transform: 'none' }]);
  });
  for (const word of spare) {
    place(word, [
      { opacity: 1, filter: 'blur(0)' },
      { opacity: 0, filter: 'blur(5px)', offset: 0.45 },
      { opacity: 0, filter: 'blur(5px)' },
    ]);
  }

  line.append(layer);
  editor.style.color = 'transparent';
  void Promise.allSettled(moves.map((move) => move.finished)).then(() => {
    editor.style.color = '';
    layer.remove();
  });
}
