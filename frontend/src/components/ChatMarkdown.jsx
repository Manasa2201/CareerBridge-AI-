// Safe, tiny Markdown renderer for AI answers (no HTML injection):
// headings, bullet / numbered lists, code blocks, **bold**, `code` and links.

function renderInline(text, keyPrefix) {
  const out = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;
  let last = 0;
  let match;
  let i = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${i++}`;
    if (token.startsWith("**")) {
      out.push(<strong key={key} className="font-semibold text-slate-900">{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`")) {
      out.push(
        <code key={key} className="px-1 py-0.5 rounded bg-slate-100 text-[0.85em] font-mono text-indigo-700">
          {token.slice(1, -1)}
        </code>
      );
    } else {
      const label = token.slice(1, token.indexOf("]"));
      out.push(
        <a key={key} href={match[2]} target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline">
          {label}
        </a>
      );
    }
    last = match.index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function ChatMarkdown({ text }) {
  const lines = (text || "").replace(/\r/g, "").split("\n");
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // ```code```
    if (line.trim().startsWith("```")) {
      const code = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) code.push(lines[i++]);
      i++;
      blocks.push(
        <pre key={`c${i}`} className="my-2 p-3 rounded-xl bg-slate-900 text-slate-100 text-xs overflow-x-auto">
          <code>{code.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // bullet list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*•]\s+/, ""));
      blocks.push(
        <ul key={`u${i}`} className="my-1.5 ml-5 list-disc space-y-1">
          {items.map((it, k) => <li key={k}>{renderInline(it, `u${i}-${k}`)}</li>)}
        </ul>
      );
      continue;
    }

    // numbered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ""));
      blocks.push(
        <ol key={`o${i}`} className="my-1.5 ml-5 list-decimal space-y-1">
          {items.map((it, k) => <li key={k}>{renderInline(it, `o${i}-${k}`)}</li>)}
        </ol>
      );
      continue;
    }

    // heading
    const h = line.match(/^#{1,4}\s+(.*)$/);
    if (h) {
      blocks.push(<p key={`h${i}`} className="mt-3 mb-1 font-bold text-slate-900">{renderInline(h[1], `h${i}`)}</p>);
      i++;
      continue;
    }

    if (line.trim() === "") {
      i++;
      continue;
    }

    // paragraph (join consecutive plain lines)
    const para = [];
    while (i < lines.length && lines[i].trim() !== "" && !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i])
           && !lines[i].trim().startsWith("```") && !/^#{1,4}\s+/.test(lines[i])) {
      para.push(lines[i++]);
    }
    blocks.push(<p key={`p${i}`} className="my-1.5">{renderInline(para.join(" "), `p${i}`)}</p>);
  }
  return <div className="text-sm leading-relaxed text-slate-700">{blocks}</div>;
}

export default ChatMarkdown;
