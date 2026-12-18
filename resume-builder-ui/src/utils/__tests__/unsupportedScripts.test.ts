import { describe, it, expect, vi } from 'vitest';
import { findUnsupportedChar, warnUnsupportedChars } from '../unsupportedScripts';
import { toastWarning } from '../toasts';

vi.mock('../toasts', () => ({ toastWarning: vi.fn() }));

describe('findUnsupportedChar', () => {
  it('flags CJK on every template', () => {
    for (const t of ['modern-no-icons', 'classic-alex-rivera']) {
      expect(findUnsupportedChar('Worked in 日本語', t)).toBe('日');
      expect(findUnsupportedChar('ひらがな', t)).toBe('ひ');
      expect(findUnsupportedChar('한국어', t)).toBe('한');
    }
  });

  it('does not flag accented Latin, emoji, or punctuation', () => {
    const text = 'Café Zoë — São Paulo, Kraków, Ångström 😀 • “quoted” €100';
    expect(findUnsupportedChar(text, 'modern-no-icons')).toBeNull();
    expect(findUnsupportedChar(text, 'classic-alex-rivera')).toBeNull();
  });

  it('flags Cyrillic only on classic, whose font is Latin-only', () => {
    expect(findUnsupportedChar('Привет', 'modern-with-icons')).toBeNull();
    expect(findUnsupportedChar('Привет', 'classic-jane-doe')).toBe('П');
  });
});

describe('warnUnsupportedChars', () => {
  it('warns once per template, not on every refresh', () => {
    warnUnsupportedChars('Café', 'modern-no-icons');
    expect(toastWarning).not.toHaveBeenCalled();
    warnUnsupportedChars('日本語', 'modern-no-icons');
    warnUnsupportedChars('日本語', 'modern-no-icons');
    expect(toastWarning).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toastWarning).mock.calls[0][0]).toContain('"日"');
  });
});
