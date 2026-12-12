import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface MathTextProps {
  text: string;
  className?: string;
}

/**
 * Normalizes messy Unicode combining accents (e.g. ẋ, θ̈, r̈) that often render
 * as garbled overlapping glyphs in Chinese system fonts, converting them into
 * clean LaTeX math segments before KaTeX rendering.
 */
function preprocessMathText(input: string): string {
  if (!input) return '';
  let s = input;

  // Replace \[ ... \] and \( ... \) with $$ ... $$ and $ ... $
  s = s.replace(/\\\[([\s\S]*?)\\\]/g, (_, expr) => `$$${expr}$$`);
  s = s.replace(/\\\(([\s\S]*?)\\\)/g, (_, expr) => `$${expr}$`);

  // Convert Unicode combining dot/ddot (U+0307, U+0308) outside of $...$ into clean LaTeX
  const parts = s.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)/g);
  return parts
    .map((part, idx) => {
      // Odd indices are already math blocks
      if (idx % 2 === 1) return part;
      return part
        .replace(/(?:\\r)?\\n(?![a-zA-Z])/g, '\n')
        .replace(/([a-zA-Zθφψ])\u0308/g, (_, ch) => {
          const map: Record<string, string> = { θ: '\\theta', φ: '\\varphi', ψ: '\\psi' };
          return `$\\ddot{${map[ch] ?? ch}}$`;
        })
        .replace(/([a-zA-Zθφψ])\u0307/g, (_, ch) => {
          const map: Record<string, string> = { θ: '\\theta', φ: '\\varphi', ψ: '\\psi' };
          return `$\\dot{${map[ch] ?? ch}}$`;
        });
    })
    .join('');
}

/**
 * Renders mixed Chinese prose and LaTeX math ($...$ and $$...$$) cleanly via KaTeX.
 */
export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  const nodes = useMemo(() => {
    const normalized = preprocessMathText(text);
    const tokens = normalized.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)/g);

    return tokens.map((token, idx) => {
      if (!token) return null;

      if (token.startsWith('$$') && token.endsWith('$$') && token.length > 4) {
        const expr = token.slice(2, -2).trim();
        try {
          const html = katex.renderToString(expr, {
            displayMode: true,
            throwOnError: false,
            strict: false,
          });
          return (
            <span
              key={idx}
              className="block my-2 overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        } catch {
          return <span key={idx}>{token}</span>;
        }
      }

      if (token.startsWith('$') && token.endsWith('$') && token.length > 2) {
        const expr = token.slice(1, -1).trim();
        try {
          const html = katex.renderToString(expr, {
            displayMode: false,
            throwOnError: false,
            strict: false,
          });
          return (
            <span
              key={idx}
              className="inline-block align-baseline mx-0.5"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        } catch {
          return <span key={idx}>{token}</span>;
        }
      }

      // Render inline **bold** markdown inside prose segments
      const boldParts = token.split(/(\*\*[^*\n]+?\*\*)/g);
      return (
        <React.Fragment key={idx}>
          {boldParts.map((bp, bIdx) =>
            bp.startsWith('**') && bp.endsWith('**') && bp.length > 4 ? (
              <strong key={bIdx} className="font-semibold text-zinc-900 dark:text-zinc-50">
                {bp.slice(2, -2)}
              </strong>
            ) : (
              <React.Fragment key={bIdx}>{bp}</React.Fragment>
            )
          )}
        </React.Fragment>
      );
    });
  }, [text]);

  return <span className={className}>{nodes}</span>;
};
