import sanitizeHtml from "sanitize-html";

/**
 * Maintained allowlist HTML sanitizer (sanitize-html) for rich-text question stems,
 * options, and explanations. Preserves safe formatting, code blocks, math spans,
 * and Amharic Unicode while stripping XSS payloads, event handlers, iframes, and
 * dangerous URL schemes.
 */
export function sanitizeRichText(input: string): string {
  if (!input) return "";

  return sanitizeHtml(input, {
    allowedTags: [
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
      "a",
    ],
    allowedAttributes: {
      code: ["class"],
      pre: ["class"],
      span: ["class"],
      a: ["href", "rel", "target"],
    },
    allowedClasses: {
      code: [/^language-[a-z0-9-]+$/],
      pre: [/^language-[a-z0-9-]+$/],
      span: ["math-inline", "math-block"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    disallowedTagsMode: "discard",
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer nofollow" }),
    },
  }).trim();
}
