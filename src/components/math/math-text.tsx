"use client";

import katex from "katex";
import "katex/dist/katex.min.css";
import { useMemo } from "react";

/**
 * Renders sanitized plain/HTML text containing LaTeX math segments
 * (`$$...$$` for display mode and `$...$` for inline mode) using self-hosted KaTeX.
 * No external CDN requests are made at runtime.
 */
export function MathText({ text, className }: { text: string; className?: string }) {
  const renderedHtml = useMemo(() => {
    const withDisplay = text.replace(/\$\$([\s\S]+?)\$\$/g, (_match, expr: string) => {
      try {
        return katex.renderToString(expr.trim(), {
          displayMode: true,
          throwOnError: false,
          strict: false,
        });
      } catch {
        return expr;
      }
    });

    return withDisplay.replace(/\$([^$\n]+?)\$/g, (_match, expr: string) => {
      try {
        return katex.renderToString(expr.trim(), {
          displayMode: false,
          throwOnError: false,
          strict: false,
        });
      } catch {
        return expr;
      }
    });
  }, [text]);

  return (
    <span
      className={className}
      // Input stems/options are already sanitized on write with `sanitize-html`
      // and KaTeX produces safe math markup.
      // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized HTML + KaTeX output
      dangerouslySetInnerHTML={{ __html: renderedHtml }}
    />
  );
}
