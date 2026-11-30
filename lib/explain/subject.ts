import { createHash } from "node:crypto";

import { fileDetail, nodeDetail } from "@/lib/map/detail";
import { foldRepository } from "@/lib/map/fold";
import type { ParseResult } from "@/parser/types";

export type FileSubject = {
  kind: "file";
  path: string;
  hash: string;
  imports: string[];
  importedBy: string[];
};

export type FolderSubject = {
  kind: "folder";
  path: string;
  hash: string;
  files: { path: string; role: string; lines: number }[];
  imports: string[];
  importedBy: string[];
};

export type Subject = FileSubject | FolderSubject;

export function fileSubject(result: ParseResult, path: string): FileSubject | null {
  const file = result.files.find((item) => item.path === path);
  const detail = fileDetail(result, path);
  if (!file || !detail) return null;
  return {
    kind: "file",
    path,
    hash: file.hash,
    imports: detail.dependsOn.map((link) => link.path),
    importedBy: detail.dependedOnBy.map((link) => link.path),
  };
}

export function folderSubject(result: ParseResult, id: string): FolderSubject | null {
  const node = foldRepository(result.files).nodes.find((item) => item.id === id);
  if (!node) return null;
  const detail = nodeDetail(result, node.id, node.files);
  if (!detail) return null;
  const members = node.files.flatMap((path) => {
    const file = result.files.find((item) => item.path === path);
    if (!file) return [];
    return [{ path, role: file.role, lines: file.lines, hash: file.hash }];
  });
  if (members.length === 0) return null;
  const imports = detail.dependsOn.map((link) => link.path);
  const importedBy = detail.dependedOnBy.map((link) => link.path);
  return {
    kind: "folder",
    path: id,
    hash: folderHash(members, imports, importedBy),
    files: members.map(({ path, role, lines }) => ({ path, role, lines })),
    imports,
    importedBy,
  };
}

// The folder's content is its files' bytes plus the paths outside it that the
// explanation is allowed to name. A neighbour change is a different explanation.
function folderHash(
  members: readonly { path: string; hash: string }[],
  imports: readonly string[],
  importedBy: readonly string[],
): string {
  const lines = [
    ...members.map((file) => `${file.path}\t${file.hash}`).sort(),
    "in",
    ...[...importedBy].sort(),
    "out",
    ...[...imports].sort(),
  ];
  return createHash("sha256").update(lines.join("\n")).digest("hex");
}
