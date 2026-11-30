import fs from "node:fs";
import path from "node:path";

// Scripts are not the Next server, so they do not read `.env.development`.
// They do read the two files Next always reads, and a value already in the
// environment wins. `.env.local` overrides `.env`.
export function loadEnv(root = process.cwd()): void {
  const loaded = new Set<string>();
  for (const name of [".env", ".env.local"]) {
    const file = path.join(root, name);
    if (!fs.existsSync(file)) continue;
    for (const raw of fs.readFileSync(file, "utf8").split("\n")) {
      const parsed = parseLine(raw);
      if (!parsed) continue;
      if (process.env[parsed.key] !== undefined && !loaded.has(parsed.key)) continue;
      process.env[parsed.key] = parsed.value;
      loaded.add(parsed.key);
    }
  }
}

function parseLine(raw: string): { key: string; value: string } | null {
  const line = raw.trim();
  if (line === "" || line.startsWith("#")) return null;
  const body = line.startsWith("export ") ? line.slice("export ".length).trim() : line;
  const eq = body.indexOf("=");
  if (eq <= 0) return null;
  const key = body.slice(0, eq).trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return null;
  return { key, value: unquote(body.slice(eq + 1).trim()) };
}

function unquote(value: string): string {
  if (value.length < 2) return value;
  const open = value[0];
  const close = value[value.length - 1];
  if ((open === '"' || open === "'") && close === open) {
    return value.slice(1, -1);
  }
  return value;
}
