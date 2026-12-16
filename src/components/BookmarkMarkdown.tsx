import React, { useMemo } from 'react';
import {
  parseBookmarkMarkdown,
  type MarkdownInlineToken,
} from '../lib/bookmarkMarkdown';

interface BookmarkMarkdownProps {
  note: string;
  className?: string;
  testId?: string;
}

function renderInlineTokens(tokens: MarkdownInlineToken[]): React.ReactNode {
  return tokens.map((token, idx) => {
    switch (token.type) {
      case 'bold':
        return (
          <strong key={idx} className="font-semibold text-[#F8FAFC]">
            {token.value}
          </strong>
        );
      case 'italic':
        return (
          <em key={idx} className="italic text-[#E2E8F0]">
            {token.value}
          </em>
        );
      case 'strike':
        return (
          <del key={idx} className="line-through text-[#64748B]">
            {token.value}
          </del>
        );
      case 'code':
        return (
          <code
            key={idx}
            className="font-mono text-[10.5px] px-1 py-0.2 rounded bg-[#1E293B] text-[#BAE6FD] border border-[rgba(186,230,253,0.14)]"
          >
            {token.value}
          </code>
        );
      case 'link':
        return (
          <a
            key={idx}
            href={token.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-[#38BDF8] underline decoration-[#38BDF8]/45 underline-offset-2 hover:text-[#7DD3FC] transition-colors break-all"
          >
            {token.label}
          </a>
        );
      case 'text':
      default:
        return <React.Fragment key={idx}>{token.value}</React.Fragment>;
    }
  });
}

/**
 * Lightweight, 100% XSS-safe Markdown renderer for bookmark annotations.
 * Renders paragraphs, bullet lists, bold, italic, strikethrough, inline code,
 * and protocol-validated http(s) links purely through React elements.
 */
export const BookmarkMarkdown: React.FC<BookmarkMarkdownProps> = ({
  note,
  className = '',
  testId,
}) => {
  const blocks = useMemo(() => parseBookmarkMarkdown(note), [note]);

  if (blocks.length === 0) return null;

  return (
    <div
      data-testid={testId}
      className={`space-y-1 text-[11.5px] leading-relaxed text-[#CBD5E1] break-words ${className}`}
    >
      {blocks.map((block, idx) => {
        if (block.type === 'list') {
          return (
            <ul key={idx} className="list-disc pl-4 space-y-0.5 marker:text-[#38BDF8]/70">
              {block.items.map((itemTokens, itemIdx) => (
                <li key={itemIdx}>{renderInlineTokens(itemTokens)}</li>
              ))}
            </ul>
          );
        }
        return <p key={idx}>{renderInlineTokens(block.tokens)}</p>;
      })}
    </div>
  );
};
