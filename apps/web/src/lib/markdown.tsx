import React from "react";

/**
 * Small, dependency-free markdown renderer for chat. Handles fenced code, inline code,
 * headings, lists, quotes, links, bold/italic. Content is escaped before formatting, so
 * agent output cannot inject HTML.
 */
export function Markdown({ text }: { text: string }) {
  const blocks = splitBlocks(text);
  return (
    <div className="prose-chat">
      {blocks.map((block, index) => {
        if (block.type === "code") {
          return (
            <pre key={index}>
              <code>{block.content}</code>
            </pre>
          );
        }
        if (block.type === "heading") {
          const level = block.level ?? 2;
          const content = inline(block.content);
          if (level === 1) return <h1 key={index}>{content}</h1>;
          if (level === 2) return <h2 key={index}>{content}</h2>;
          return <h3 key={index}>{content}</h3>;
        }
        if (block.type === "list") {
          const items = block.content.split("\n").filter(Boolean);
          return block.ordered ? (
            <ol key={index}>{items.map((item, i) => <li key={i}>{inline(item)}</li>)}</ol>
          ) : (
            <ul key={index}>{items.map((item, i) => <li key={i}>{inline(item)}</li>)}</ul>
          );
        }
        if (block.type === "quote") {
          return <blockquote key={index}>{inline(block.content)}</blockquote>;
        }
        return <p key={index}>{inline(block.content)}</p>;
      })}
    </div>
  );
}

interface Block {
  type: "code" | "heading" | "list" | "quote" | "paragraph";
  content: string;
  level?: number;
  ordered?: boolean;
}

function splitBlocks(text: string): Block[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const fence = /^```/.test(line.trim());
    if (fence) {
      const content: string[] = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i]!.trim())) {
        content.push(lines[i]!);
        i += 1;
      }
      i += 1;
      blocks.push({ type: "code", content: content.join("\n") });
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1]!.length, content: heading[2] ?? "" });
      i += 1;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i]!)) {
        quote.push(lines[i]!.replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ type: "quote", content: quote.join("\n") });
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i]!)) {
        items.push(lines[i]!.replace(/^\s*([-*]|\d+\.)\s+/, ""));
        i += 1;
      }
      blocks.push({ type: "list", content: items.join("\n"), ordered });
      continue;
    }
    if (line.trim() === "") {
      i += 1;
      continue;
    }
    const paragraph: string[] = [line];
    i += 1;
    while (i < lines.length && lines[i]!.trim() !== "" && !/^```|^#{1,3}\s|^>|^\s*([-*]|\d+\.)\s+/.test(lines[i]!)) {
      paragraph.push(lines[i]!);
      i += 1;
    }
    blocks.push({ type: "paragraph", content: paragraph.join("\n") });
  }
  return blocks;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function inline(text: string): React.ReactNode {
  const escaped = escapeHtml(text);
  const tokens: React.ReactNode[] = [];
  // Split on inline code first so formatting inside code is ignored.
  const parts = escaped.split(/(`[^`]+`)/g);
  parts.forEach((part, index) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 1) {
      tokens.push(<code key={index}>{part.slice(1, -1)}</code>);
      return;
    }
    const formatted = part
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer noopener">$1</a>');
    tokens.push(<span key={index} dangerouslySetInnerHTML={{ __html: formatted }} />);
  });
  return tokens;
}
