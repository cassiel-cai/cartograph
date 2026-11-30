// The prompt allows three marks: inline code, bold, and bullets. Anything else
// that looks like markdown is dropped here, so a heading or a stray star never
// reaches the pane as a character.

export type Span =
  | { kind: "text"; text: string }
  | { kind: "bold"; spans: Span[] }
  | { kind: "code"; text: string; path: string | null };

export type Block =
  | { kind: "paragraph"; spans: Span[] }
  | { kind: "list"; items: Span[][] };

const PATH_CHAR = /[A-Za-z0-9_./-]/;

export function proseBlocks(source: string, paths: readonly string[]): Block[] {
  const known = [...paths].sort((left, right) => right.length - left.length);
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: string[] | null = null;

  const flushParagraph = () => {
    const text = paragraph.join(" ").trim();
    paragraph = [];
    if (text.length === 0) return;
    blocks.push({ kind: "paragraph", spans: inlineSpans(text, known) });
  };
  const flushList = () => {
    if (!list || list.length === 0) {
      list = null;
      return;
    }
    blocks.push({
      kind: "list",
      items: list.map((item) => inlineSpans(item, known)),
    });
    list = null;
  };

  for (const raw of source.split("\n")) {
    const line = normalizeLine(raw);
    if (line.kind === "blank") {
      flushParagraph();
      flushList();
      continue;
    }
    if (line.kind === "bullet") {
      flushParagraph();
      list = list ?? [];
      list.push(line.text);
      continue;
    }
    flushList();
    paragraph.push(line.text);
  }
  flushParagraph();
  flushList();
  return blocks;
}

function normalizeLine(
  raw: string,
): { kind: "blank" } | { kind: "bullet" | "text"; text: string } {
  let text = raw.trim();
  if (/^`{3}/.test(text)) return { kind: "blank" };
  text = text.replace(/^#{1,6}\s*/, "");
  if (text.length === 0) return { kind: "blank" };
  const bullet = /^[-*]\s+/.exec(text);
  if (bullet) {
    const body = text.slice(bullet[0].length).trim();
    return body.length === 0 ? { kind: "blank" } : { kind: "bullet", text: body };
  }
  return { kind: "text", text };
}

function inlineSpans(input: string, paths: readonly string[]): Span[] {
  const spans: Span[] = [];
  let text = "";
  let index = 0;

  const flush = () => {
    if (text.length === 0) return;
    spans.push(...linkPaths(text, paths));
    text = "";
  };

  while (index < input.length) {
    if (input.startsWith("**", index)) {
      const end = input.indexOf("**", index + 2);
      if (end !== -1) {
        flush();
        const inner = input.slice(index + 2, end);
        if (inner.length > 0) {
          spans.push({ kind: "bold", spans: inlineSpans(inner.replaceAll("**", ""), paths) });
        }
        index = end + 2;
        continue;
      }
      index += 2;
      continue;
    }
    if (input[index] === "`") {
      const end = input.indexOf("`", index + 1);
      if (end !== -1) {
        flush();
        const code = input.slice(index + 1, end);
        if (code.length > 0) {
          spans.push({ kind: "code", text: code, path: exactPath(code, paths) });
        }
        index = end + 1;
        continue;
      }
      index += 1;
      continue;
    }
    const char = input[index];
    if (char === "*" || char === "#" || char === "`") {
      index += 1;
      continue;
    }
    text += char;
    index += 1;
  }
  flush();
  return spans;
}

function exactPath(text: string, paths: readonly string[]): string | null {
  const trimmed = text.trim();
  return paths.find((path) => path === trimmed) ?? null;
}

function linkPaths(text: string, paths: readonly string[]): Span[] {
  const spans: Span[] = [];
  let rest = text;
  while (rest.length > 0) {
    const found = earliestPath(rest, paths);
    if (!found) {
      spans.push({ kind: "text", text: rest });
      break;
    }
    if (found.index > 0) {
      spans.push({ kind: "text", text: rest.slice(0, found.index) });
    }
    spans.push({ kind: "code", text: found.path, path: found.path });
    rest = rest.slice(found.index + found.path.length);
  }
  return spans;
}

function earliestPath(
  text: string,
  paths: readonly string[],
): { index: number; path: string } | null {
  let found: { index: number; path: string } | null = null;
  for (const path of paths) {
    let from = 0;
    while (from <= text.length - path.length) {
      const index = text.indexOf(path, from);
      if (index === -1) break;
      if (bounded(text, index, path)) {
        if (
          !found ||
          index < found.index ||
          (index === found.index && path.length > found.path.length)
        ) {
          found = { index, path };
        }
        break;
      }
      from = index + 1;
    }
  }
  return found;
}

function bounded(text: string, index: number, path: string): boolean {
  const before = index === 0 ? "" : text[index - 1];
  const after = text[index + path.length] ?? "";
  if (before && PATH_CHAR.test(before)) return false;
  if (after && PATH_CHAR.test(after)) return false;
  return true;
}
