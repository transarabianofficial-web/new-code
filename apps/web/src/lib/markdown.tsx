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

function safeHttpHref(value: string): string | null {
  if (!/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function inline(text: string): React.ReactNode {
  let key = 0;
  const renderFormatted = (source: string): React.ReactNode[] => {
    const nodes: React.ReactNode[] = [];
    const pattern = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|(^|[^*])\*([^*]+)\*/g;
    let cursor = 0;
    for (const match of source.matchAll(pattern)) {
      const index = match.index ?? 0;
      if (index > cursor) nodes.push(source.slice(cursor, index));
      const tokenKey = key++;
      if (match[1] !== undefined && match[2] !== undefined) {
        const href = safeHttpHref(match[2]);
        nodes.push(href
          ? <a key={tokenKey} href={href} target="_blank" rel="noreferrer noopener">{renderFormatted(match[1])}</a>
          : match[0]);
      } else if (match[3] !== undefined) {
        nodes.push(<strong key={tokenKey}>{renderFormatted(match[3])}</strong>);
      } else if (match[5] !== undefined) {
        nodes.push(match[4] ?? "", <em key={tokenKey}>{renderFormatted(match[5])}</em>);
      } else {
        nodes.push(match[0]);
      }
      cursor = index + match[0].length;
    }
    if (cursor < source.length) nodes.push(source.slice(cursor));
    return nodes;
  };

  const tokens: React.ReactNode[] = [];
  // Split on inline code first so formatting inside code is ignored.
  for (const part of text.split(/(`[^`]+`)/g)) {
    const tokenKey = key++;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 1) {
      tokens.push(<code key={tokenKey}>{part.slice(1, -1)}</code>);
    } else {
      tokens.push(...renderFormatted(part));
    }
  }
  return tokens;
}
