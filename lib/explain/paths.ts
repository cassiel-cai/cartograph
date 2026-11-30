// A path shaped token is something an explanation could be naming as a file.
// Set membership against the tokens in the prompt is the whole check: a token
// that was not in that prompt was invented. A single slash between two plain
// words is ordinary English ("and/or"), so that shape is not a path.
//
// The functions keep their patterns inside the body. A hosted evaluator runs
// `Function.toString()` of these two and nothing else.

export function pathTokens(text: string): string[] {
  const segment = "[A-Za-z0-9_@][A-Za-z0-9_@.-]*";
  const name = "[A-Za-z0-9_@][A-Za-z0-9_@-]*";
  const sourceExt = "mts|cts|mjs|cjs|tsx|jsx|ts|json";
  // The trailing boundary allows a sentence period. Dots stay out of the path
  // name so a period after an extension is not swallowed into the token.
  const patterns = [
    new RegExp(
      `(?<![A-Za-z0-9_./-])((?:${name}/)+${name}(?:\\.(?:${sourceExt}|js|md))?)(?![A-Za-z0-9_/-])`,
      "g",
    ),
    new RegExp(
      `(?<![A-Za-z0-9_./-])(${segment}\\.(?:${sourceExt}))(?![A-Za-z0-9_/-])`,
      "g",
    ),
    new RegExp(
      `(?<![A-Za-z0-9_./-])([A-Za-z0-9_@]*[-_][A-Za-z0-9_@.-]*\\.(?:js|md))(?![A-Za-z0-9_/-])`,
      "g",
    ),
  ];
  const found = new Set<string>();
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const token = match[1];
      const index = match.index ?? 0;
      if (!token) continue;
      const look = text.slice(Math.max(0, index - 12), index);
      if (look.includes("://")) continue;
      if (token.includes("/")) {
        const plain =
          !token.includes(".") && !token.includes("-") && !token.includes("_");
        if (plain && token.split("/").length === 2) continue;
      }
      found.add(token);
    }
  }
  return [...found];
}

export function scoreShownPaths(
  text: string,
  shown: readonly string[],
): { score: number; invented: string[]; comment: string } {
  const allowed = new Set(shown);
  const invented = pathTokens(text).filter((token) => !allowed.has(token));
  if (invented.length === 0) {
    return {
      score: 1,
      invented,
      comment: "Every path shaped token is in the set the model was shown.",
    };
  }
  const lines = invented.map((token) => {
    const index = text.indexOf(token);
    const start = Math.max(0, index - 48);
    const end = Math.min(text.length, index + token.length + 48);
    const excerpt = text.slice(start, end).replace(/\s+/g, " ");
    return `${token}: ${excerpt}`;
  });
  return { score: 0, invented, comment: lines.join("\n") };
}
