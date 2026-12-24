/**
 * Strip dangerous tags, event handlers, and javascript:/data: URIs from rich text before rendering.
 */
export function sanitizeHtml(html: string): string {
  if (!html) return ''
  return html
    .replace(/<(script|style|iframe|object|embed|form|meta|link)[\s\S]*?>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|form|meta|link)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(href|src)\s*=\s*(?:"\s*(?:javascript|data|vbscript):[^"]*"|'\s*(?:javascript|data|vbscript):[^']*')/gi, ' $1="#"')
}
