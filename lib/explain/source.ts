import { createHash } from "node:crypto";

import { canonicalRepositoryUrl } from "@/lib/pipeline/url";

const SOURCE_LIMIT = 200_000;

export type SourceFile =
  | { ok: true; text: string; hash: string }
  | { ok: false; error: "source" | "too-long"; detail?: string };

export async function sourceAtCommit(
  repositoryUrl: string,
  commitSha: string,
  path: string,
): Promise<SourceFile> {
  const ref = canonicalRepositoryUrl(repositoryUrl);
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  const url = `https://raw.githubusercontent.com/${ref.owner}/${ref.repo}/${commitSha}/${encoded}`;
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "user-agent": "cartograph" },
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, error: "source", detail };
  }
  if (!response.ok) {
    return {
      ok: false,
      error: "source",
      detail: `GitHub returned ${response.status} for ${path} at ${commitSha.slice(0, 7)}.`,
    };
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if (text.length > SOURCE_LIMIT) return { ok: false, error: "too-long" };
  return {
    ok: true,
    text,
    hash: createHash("sha256").update(bytes).digest("hex"),
  };
}
