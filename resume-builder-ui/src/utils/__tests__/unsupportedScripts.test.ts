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

  it('does not flag scripts both templates draw', () => {
    const text = 'Αθήνα Привет עברית العربية گچپژ';
    expect(findUnsupportedChar(text, 'modern-with-icons')).toBeNull();
    expect(findUnsupportedChar(text, 'classic-jane-doe')).toBeNull();
  });

  it('flags Thai and Tamil everywhere, Devanagari nowhere, Urdu on classic', () => {
    expect(findUnsupportedChar('ไทย', 'classic-jane-doe')).toBe('ไ');
    expect(findUnsupportedChar('ไทย', 'modern-no-icons')).toBe('ไ');
    expect(findUnsupportedChar('हिन्दी', 'classic-jane-doe')).toBeNull();
    expect(findUnsupportedChar('हिन्दी', 'modern-no-icons')).toBeNull();
    expect(findUnsupportedChar('தமிழ்', 'modern-no-icons')).toBe('த');
    expect(findUnsupportedChar('தமிழ்', 'classic-jane-doe')).toBe('த');
    expect(findUnsupportedChar('ہیں', 'classic-jane-doe')).toBe('ہ');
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
