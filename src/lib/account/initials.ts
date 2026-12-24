/**
 * Extract initials from a user's full name:
 * - "Manish Pal" -> "MP"
 * - "Manish Kumar Pal" -> "MP" (first and last word)
 * - "Manish" -> "M" (single word -> 1 letter)
 * - "" / whitespace -> null (caller falls back to generic icon)
 */
export function getInitials(fullName?: string | null): string | null {
  const words = (fullName ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (words.length === 0) return null
  if (words.length === 1) return words[0][0].toUpperCase()
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase()
}
