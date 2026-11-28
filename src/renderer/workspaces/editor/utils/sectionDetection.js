/**
 * Scans backward from `cursorLine` (0-indexed) through the lines of `content`
 * to find the nearest ATX markdown heading (# / ## / ### …).
 *
 * Returns the heading text with leading '#' characters and whitespace stripped,
 * or null if no heading is found above the cursor.
 *
 * @param {string} content - Full document content
 * @param {number} cursorLine - 0-indexed line number of the cursor
 * @returns {string | null}
 */
export function detectSection(content, cursorLine) {
  if (!content || cursorLine < 0) return null;
  const lines = content.split("\n");
  for (let i = Math.min(cursorLine, lines.length - 1); i >= 0; i--) {
    const line = lines[i];
    const match = line.match(/^(#{1,6})\s+(.+)/);
    if (match) {
      return match[2].trim();
    }
  }
  return null;
}
