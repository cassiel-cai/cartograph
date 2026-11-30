import fs from "node:fs";
import path from "node:path";

import type { ClassifiedRole } from "../lib/explain/prompt";
import { detectAdapter } from "../parser/adapters";
import { parseRepository } from "../parser/parse";
import { ROLE } from "../parser/taxonomy";
import type { ParseResult } from "../parser/types";
import { walk } from "../parser/walk";

// Convention roles the classifier is allowed to say. Page, route, controller
// and the rest are not in this map, so they never enter the dataset.
const GROUND_TRUTH: Record<string, ClassifiedRole> = {
  [ROLE.components]: "component",
  [ROLE.hooks]: "hook",
  [ROLE.services]: "service",
  [ROLE.models]: "model",
  [ROLE.config]: "config",
};

export type HeldOutFile = {
  root: string;
  path: string;
  role: ClassifiedRole;
  source: string;
};

const ROOTS = ["evals/corpus/react", "evals/corpus/express"];

export function heldOutFiles(cwd = process.cwd()): HeldOutFile[] {
  const files: HeldOutFile[] = [];
  for (const relative of ROOTS) {
    const root = path.join(cwd, relative);
    const result = parseRoot(root);
    for (const file of result.files) {
      const role = GROUND_TRUTH[file.role];
      if (!role) continue;
      const source = fs.readFileSync(path.join(root, file.path), "utf8");
      files.push({ root: relative, path: file.path, role, source });
    }
  }
  files.sort((left, right) =>
    `${left.root}/${left.path}`.localeCompare(`${right.root}/${right.path}`),
  );
  return files;
}

function parseRoot(root: string): ParseResult {
  const candidates = walk(root, []).candidates.map((candidate) => candidate.path);
  return parseRepository(root, detectAdapter(root, candidates));
}
