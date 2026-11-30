import { auth } from "@clerk/nextjs/server";

import { getAnalysis } from "@/lib/analyses";
import { loadStoredMap } from "@/lib/map/load-stored";
import type { Locale } from "@/lib/locale";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fallbackRole } from "@/parser/taxonomy";

import { readExplanation, readRole, writeExplanation, writeRole } from "./cache";
import { complete, traced } from "./call";
import { freshness } from "./fresh";
import {
  answerText,
  FILE_PROMPT_ID,
  FOLDER_PROMPT_ID,
  filePrompt,
  folderPrompt,
  readRole as parseRole,
  ROLE_PROMPT_ID,
  rolePrompt,
} from "./prompt";
import { pathTokens } from "./paths";
import { sourceAtCommit } from "./source";
import { fileSubject, folderSubject } from "./subject";
import type { ClassifyResult, ExplainResult } from "./types";

export async function explainSubject(
  analysisId: number,
  kind: "file" | "folder",
  path: string,
  locale: Locale,
): Promise<ExplainResult> {
  if (!process.env.DEEPSEEK_API_KEY) return { ok: false, error: "missing-key" };

  const loaded = await loadContext(analysisId);
  if (!loaded.ok) return loaded;
  const { orgId, analysis, result, client } = loaded;

  const subject =
    kind === "file" ? fileSubject(result, path) : folderSubject(result, path);
  if (!subject) return { ok: false, error: "not-found" };

  let source = "";
  if (subject.kind === "file") {
    if (!analysis.commitSha) return { ok: false, error: "source", detail: "This analysis has no commit." };
    const file = await sourceAtCommit(analysis.repositoryUrl, analysis.commitSha, subject.path);
    if (!file.ok) return { ok: false, error: file.error, detail: file.detail };
    if (file.hash !== subject.hash) return { ok: false, error: "hash-mismatch" };
    source = file.text;
  }

  const promptId = subject.kind === "file" ? FILE_PROMPT_ID : FOLDER_PROMPT_ID;
  const key = {
    analysisId,
    kind: subject.kind,
    path: subject.path,
    promptId,
    locale,
    contentHash: subject.hash,
  };

  const prompt =
    subject.kind === "file"
      ? filePrompt(subject, source, locale)
      : folderPrompt(subject, locale);
  const shownPaths = pathTokens(`${prompt.system}\n${prompt.user}`);

  let body: string;
  try {
    body = await traced(
      subject.kind === "file" ? "explain-file" : "explain-folder",
      async () => {
        const hit = await readExplanation(client, key);
        if (hit) return hit;
        const text = answerText(
          await complete(
            [
              { role: "system", content: prompt.system },
              { role: "user", content: prompt.user },
            ],
            900,
          ),
        );
        if (text.length === 0) throw new Error("The model returned an empty explanation.");
        await writeExplanation(client, orgId, key, text);
        return text;
      },
      { shownPaths },
    );
  } catch (error) {
    return { ok: false, error: "model", detail: message(error) };
  }

  const fresh = await freshness({
    repositoryUrl: analysis.repositoryUrl,
    commitSha: analysis.commitSha,
    kind: subject.kind,
    path: subject.path,
    hash: subject.hash,
  });
  return { ok: true, body, fresh };
}

export async function classifyFile(
  analysisId: number,
  path: string,
): Promise<ClassifyResult> {
  if (!process.env.DEEPSEEK_API_KEY) return { ok: false, error: "missing-key" };

  const loaded = await loadContext(analysisId);
  if (!loaded.ok) return loaded;
  const { orgId, analysis, result, client } = loaded;

  const file = result.files.find((item) => item.path === path);
  if (!file) return { ok: false, error: "not-found" };
  const fallback = fallbackRole(result.adapter);
  if (!fallback || file.role !== fallback) {
    return { ok: false, error: "role", detail: "Convention already assigned this file a role." };
  }
  if (!analysis.commitSha) return { ok: false, error: "source", detail: "This analysis has no commit." };

  const source = await sourceAtCommit(analysis.repositoryUrl, analysis.commitSha, path);
  if (!source.ok) return { ok: false, error: source.error, detail: source.detail };
  if (source.hash !== file.hash) return { ok: false, error: "hash-mismatch" };

  const key = {
    analysisId,
    path,
    promptId: ROLE_PROMPT_ID,
    contentHash: file.hash,
  };

  try {
    const role = await traced("classify-role", async () => {
      const hit = await readRole(client, key);
      if (hit) return hit;
      const prompt = rolePrompt(path, source.text);
      const word = parseRole(
        answerText(
          await complete(
            [
              { role: "system", content: prompt.system },
              { role: "user", content: prompt.user },
            ],
            24,
          ),
        ),
      );
      if (!word) throw new Error("The model did not answer with an allowed role.");
      await writeRole(client, orgId, key, word);
      return word;
    });
    return { ok: true, role };
  } catch (error) {
    return { ok: false, error: "model", detail: message(error) };
  }
}

async function loadContext(analysisId: number): Promise<
  | {
      ok: true;
      orgId: string;
      analysis: NonNullable<Awaited<ReturnType<typeof getAnalysis>>["analysis"]>;
      result: Extract<Awaited<ReturnType<typeof loadStoredMap>>, { kind: "current" }>["result"];
      client: ReturnType<typeof createServerSupabaseClient>;
    }
  | { ok: false; error: "not-found" | "unreadable"; detail?: string }
> {
  const { orgId } = await auth();
  if (!orgId || !Number.isInteger(analysisId) || analysisId < 1) {
    return { ok: false, error: "not-found" };
  }
  const [{ analysis }, stored, client] = await Promise.all([
    getAnalysis(analysisId),
    loadStoredMap(analysisId),
    Promise.resolve(createServerSupabaseClient()),
  ]);
  if (!analysis || analysis.state !== "complete" || !stored) {
    return { ok: false, error: "not-found" };
  }
  if (stored.kind === "outdated") return { ok: false, error: "unreadable" };
  if (stored.kind === "unreadable") {
    return { ok: false, error: "unreadable", detail: stored.reason };
  }
  return { ok: true, orgId, analysis, result: stored.result, client };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
