/**
 * Conservative allowlist HTML sanitizer for rich-text question stems, options,
 * and explanations. Preserves safe formatting, code blocks, math markers,
 * and Amharic Unicode while stripping scripts, event handlers, iframes,
 * styles, and dangerous URLs.
 */

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "sub",
  "sup",
  "ul",
  "ol",
  "li",
  "blockquote",
  "code",
  "pre",
  "span",
  "h3",
  "h4",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
]);

export function sanitizeRichText(input: string): string {
  if (!input) return "";

  // 1. Remove dangerous container blocks completely including contents
  let output = input
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, "")
    .replace(/<embed\b[^>]*>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  // 2. Process remaining tags against strict allowlist
  output = output.replace(/<\/?([a-zA-Z0-9]+)(\s[^>]*)?>/g, (full, rawTag: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      return "";
    }
    const isClosing = full.startsWith("</");
    if (isClosing) {
      return `</${tag}>`;
    }
    // Strip all attributes except safe class on code/span for math/code styling
    const classMatch = full.match(/\bclass\s*=\s*"([^"]*)"/i);
    if ((tag === "code" || tag === "span" || tag === "pre") && classMatch?.[1]) {
      const safeClasses = classMatch[1]
        .split(/\s+/)
        .filter((c) => /^(language-[a-z0-9-]+|math-inline|math-block)$/.test(c))
        .join(" ");
      return safeClasses ? `<${tag} class="${safeClasses}">` : `<${tag}>`;
    }
    return `<${tag}>`;
  });

  // 3. Neutralize any leftover javascript:/data: pseudo-protocols
  output = output.replace(/javascript\s*:/gi, "");
  return output.trim();
}
