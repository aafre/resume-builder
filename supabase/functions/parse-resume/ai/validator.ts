/**
 * Schema validation utility
 * Validates AI-generated JSON against ResumeTemplate schema (Pydantic-style validation)
 */

import type { ResumeTemplate } from '../types.ts';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

const VALID_SECTION_TYPES = [
  'text',
  'bulleted-list',
  'inline-list',
  'dynamic-column-list',
  'experience',
  'education',
];

/** Flatten whatever the AI returned for a list item into printable text. */
function toText(value: any): string {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'object') return String(value);
  return Object.values(value).map(toText).filter(Boolean).join(', ');
}

/**
 * Sanitize education year field
 * Extracts 4-digit graduation year from malformed strings
 * @param yearString - Year string from AI (may contain extra text)
 * @returns Object with cleaned year and modification flag
 */
function sanitizeEducationYear(yearString: string): {
  cleaned: string;
  wasModified: boolean;
} {
  const trimmedYear = yearString.trim();

  // Already clean - just a 4-digit year
  if (/^\d{4}$/.test(trimmedYear)) {
    return { cleaned: trimmedYear, wasModified: false };
  }

  // Try to extract all 4-digit sequences and take the LAST one (graduation year)
  const matches = trimmedYear.match(/\b\d{4}\b/g);
  if (matches && matches.length > 0) {
    // Take the last match - for "2018-2022" this gives "2022" (graduation year)
    return { cleaned: matches[matches.length - 1], wasModified: true };
  }

  // No year found - return empty (permissive).
  // Only consider it modified if the original string had non-whitespace content.
  return { cleaned: '', wasModified: trimmedYear !== '' };
}

/**
 * Validate and sanitize resume JSON against schema
 * 100% PERMISSIVE: Fixes data instead of rejecting it
 * @param data - AI-generated JSON data
 * @returns Validation result (always valid: true)
 */
export function validateResumeSchema(data: any): ValidationResult {
  // 100% permissive - we NEVER reject, we FIX the data
  const warnings: string[] = [];

  // === 1. Ensure data is an object ===
  if (typeof data !== 'object' || data === null) {
    data = { contact_info: {}, sections: [] };
  }

  // === 2. Fix contact_info ===
  if (!data.contact_info || typeof data.contact_info !== 'object') {
    data.contact_info = {};
  }

  // === 3. Fix sections ===
  if (!data.sections || !Array.isArray(data.sections)) {
    data.sections = [];
  }

  // === 4. Fix each section (coerce types, fill defaults) ===
  data.sections.forEach((section: any) => {
    // Ensure section is object - if not, skip it
    if (typeof section !== 'object' || section === null) {
      return;
    }

    // Coerce section.name to string
    if (typeof section.name !== 'string') {
      section.name = section.name ? String(section.name) : '';
    }

    // Coerce section.type to string
    if (typeof section.type !== 'string') {
      section.type = section.type ? String(section.type) : 'text';
    }

    // Templates skip types they don't know, so the section would vanish from the PDF
    if (!VALID_SECTION_TYPES.includes(section.type)) {
      section.type = typeof section.content === 'string' ? 'text' : 'bulleted-list';
    }

    // Fix content based on section type
    if (section.type === 'text') {
      // Coerce to string
      if (typeof section.content !== 'string') {
        section.content = Array.isArray(section.content)
          ? section.content.map(toText).join('\n')
          : toText(section.content);
      }
    }

    if (['bulleted-list', 'inline-list', 'dynamic-column-list'].includes(section.type)) {
      // Coerce to array of strings
      const items = Array.isArray(section.content)
        ? section.content
        : toText(section.content).split('\n');
      section.content = items.map(toText).filter((item: string) => item.trim());
    }

    if (section.type === 'experience') {
      // Coerce to array
      if (!Array.isArray(section.content)) {
        section.content = [];
      } else {
        // Fix each experience item
        section.content = section.content.map((exp: any) => {
          if (typeof exp !== 'object' || exp === null) exp = {};

          return {
            company: typeof exp.company === 'string' ? exp.company : '',
            title: typeof exp.title === 'string' ? exp.title : '',
            dates: typeof exp.dates === 'string' ? exp.dates : '',
            description: Array.isArray(exp.description)
              ? exp.description.map((d: any) => String(d || ''))
              : [],
            icon: exp.icon || null
          };
        });
      }
    }

    if (section.type === 'education') {
      // Coerce to array
      if (!Array.isArray(section.content)) {
        section.content = [];
      } else {
        // Fix each education item
        let yearsSanitized = 0;
        section.content = section.content.map((edu: any) => {
          if (typeof edu !== 'object' || edu === null) edu = {};

          // Sanitize year field
          const yearString = typeof edu.year === 'string' ? edu.year : '';
          const { cleaned, wasModified } = sanitizeEducationYear(yearString);
          if (wasModified) yearsSanitized++;

          return {
            degree: typeof edu.degree === 'string' ? edu.degree : '',
            school: typeof edu.school === 'string' ? edu.school : '',
            year: cleaned,
            field_of_study: typeof edu.field_of_study === 'string' ? edu.field_of_study : '',
            icon: edu.icon || null
          };
        });

        // Add warning if any years were sanitized
        if (yearsSanitized > 0) {
          warnings.push(
            `Education: ${yearsSanitized} graduation year${yearsSanitized > 1 ? 's were' : ' was'} automatically extracted from additional text. Please verify accuracy.`
          );
        }
      }
    }
  });

  // ALWAYS return valid: true - we fixed everything
  return {
    valid: true,
    errors: [],  // No errors, ever
    warnings
  };
}
