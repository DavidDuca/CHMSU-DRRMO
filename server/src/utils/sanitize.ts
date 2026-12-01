import sanitizeHtml from 'sanitize-html';

/** Strip all HTML/script from user-supplied free text. */
export function cleanText(input: string): string {
  return sanitizeHtml(input, { allowedTags: [], allowedAttributes: {} }).trim();
}
