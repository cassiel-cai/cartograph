import { repositoryHead } from "@/lib/pipeline/fetch";

import { sourceAtCommit } from "./source";
import type { Freshness } from "./types";

// The analysed commit against the repository's default branch, and for a file
// the hash of that file on the new commit. A match means the explanation is
// still about the repository as it is now.
export async function freshness(input: {
  repositoryUrl: string;
  commitSha: string | null;
  kind: "file" | "folder";
  path: string;
  hash: string;
}): Promise<Freshness> {
  if (!input.commitSha) return { state: "unknown" };
  let head: string;
  try {
    head = await repositoryHead(input.repositoryUrl);
  } catch {
    return { state: "unknown" };
  }
  if (head === input.commitSha) return { state: "current" };
  if (input.kind === "folder") return { state: "stale", fileChanged: false };

  const live = await sourceAtCommit(input.repositoryUrl, head, input.path);
  if (!live.ok) {
    const gone = live.detail?.includes("returned 404") ?? false;
    return { state: "stale", fileChanged: gone };
  }
  return { state: "stale", fileChanged: live.hash !== input.hash };
}
