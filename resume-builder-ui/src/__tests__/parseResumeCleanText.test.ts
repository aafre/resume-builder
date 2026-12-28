import { describe, it, expect } from 'vitest';
import { cleanText, hasReadableText } from '../../../supabase/functions/parse-resume/utils/clean-text';

describe('parse-resume cleanText', () => {
  it('keeps slash dates and grades, drops page counters', () => {
    expect(cleanText('Acme   Ltd\n\n 03/2019 - 11/2021 \nGPA 3.8/4.0\nPage 1 of 2')).toBe(
      'Acme Ltd\n03/2019 - 11/2021\nGPA 3.8/4.0'
    );
  });

  it('accepts text in any language and refuses near-empty scans', () => {
    expect(hasReadableText('张伟 软件工程师 工作经历 教育背景 '.repeat(4))).toBe(true);
    expect(hasReadableText(' \n 1 \n 2 ')).toBe(false);
  });
});
