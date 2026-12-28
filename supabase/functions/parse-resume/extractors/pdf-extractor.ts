/**
 * PDF text extraction utility
 * Extracts plain text from PDF files using pdf-parse library
 */

import pdf from 'npm:pdf-parse@1.1.1';
import { Buffer } from 'node:buffer';
import { cleanText } from '../utils/clean-text.ts';

/**
 * pdf-parse's default page renderer, plus link URLs. Resumes often show only a
 * handle ("Jane-Doe"), with the real URL held in the PDF's link annotation.
 */
async function renderPage(page: any, links: Set<string>): Promise<string> {
  for (const annotation of await page.getAnnotations()) {
    if (/^https?:/i.test(annotation.url ?? '')) links.add(annotation.url);
  }

  const { items } = await page.getTextContent({
    normalizeWhitespace: false,
    disableCombineTextItems: false,
  });
  let lastY: number | undefined;
  let text = '';
  for (const item of items) {
    const y = item.transform[5];
    text += lastY === undefined || lastY === y ? item.str : '\n' + item.str;
    lastY = y;
  }
  return text;
}

/**
 * Extract text content from PDF file
 * @param fileBuffer - ArrayBuffer containing PDF bytes
 * @returns Extracted plain text
 * @throws Error if PDF extraction fails
 */
export async function extractTextFromPDF(
  fileBuffer: ArrayBuffer
): Promise<string> {
  try {
    // Convert ArrayBuffer to Node.js Buffer for pdf-parse
    const buffer = Buffer.from(fileBuffer);

    // Extract text using pdf-parse
    const links = new Set<string>();
    const data = await pdf(buffer, {
      pagerender: (page: any) => renderPage(page, links),
    });

    const text = cleanText(data.text);
    return text && links.size ? `${text}\nLINKS IN DOCUMENT:\n${[...links].join('\n')}` : text;
  } catch (error) {
    throw new Error(`PDF extraction failed: ${error.message}`);
  }
}
