import type { SupabaseClient } from "@supabase/supabase-js";

import { MODEL_VERSION } from "@/lib/ai/client";
import type { Locale } from "@/lib/locale";

type ExplanationKey = {
  analysisId: number;
  kind: "file" | "folder";
  path: string;
  promptId: string;
  locale: Locale;
  contentHash: string;
};

export async function readExplanation(
  client: SupabaseClient,
  key: ExplanationKey,
): Promise<string | null> {
  const { data, error } = await client
    .from("explanations")
    .select("content_hash, body")
    .eq("analysis_id", key.analysisId)
    .eq("subject_kind", key.kind)
    .eq("subject_path", key.path)
    .eq("model", MODEL_VERSION)
    .eq("prompt_id", key.promptId)
    .eq("locale", key.locale)
    .limit(1);

  if (error) throw new Error(`Could not read the explanation cache: ${error.message}`);
  const row = firstRow(data);
  if (!row) return null;
  if (row.content_hash !== key.contentHash) return null;
  return typeof row.body === "string" ? row.body : null;
}

export async function writeExplanation(
  client: SupabaseClient,
  organizationId: string,
  key: ExplanationKey,
  body: string,
): Promise<void> {
  const { error } = await client.from("explanations").upsert(
    {
      organization_id: organizationId,
      analysis_id: key.analysisId,
      subject_kind: key.kind,
      subject_path: key.path,
      model: MODEL_VERSION,
      prompt_id: key.promptId,
      locale: key.locale,
      content_hash: key.contentHash,
      body,
    },
    { onConflict: "analysis_id,subject_kind,subject_path,model,prompt_id,locale" },
  );
  if (error) throw new Error(`Could not store the explanation: ${error.message}`);
}

type RoleKey = {
  analysisId: number;
  path: string;
  promptId: string;
  contentHash: string;
};

export async function readRole(
  client: SupabaseClient,
  key: RoleKey,
): Promise<string | null> {
  const { data, error } = await client
    .from("file_roles")
    .select("content_hash, role")
    .eq("analysis_id", key.analysisId)
    .eq("path", key.path)
    .eq("model", MODEL_VERSION)
    .eq("prompt_id", key.promptId)
    .limit(1);

  if (error) throw new Error(`Could not read the role cache: ${error.message}`);
  const row = firstRow(data);
  if (!row || row.content_hash !== key.contentHash) return null;
  return typeof row.role === "string" ? row.role : null;
}

export async function writeRole(
  client: SupabaseClient,
  organizationId: string,
  key: RoleKey,
  role: string,
): Promise<void> {
  const { error } = await client.from("file_roles").upsert(
    {
      organization_id: organizationId,
      analysis_id: key.analysisId,
      path: key.path,
      model: MODEL_VERSION,
      prompt_id: key.promptId,
      content_hash: key.contentHash,
      role,
    },
    { onConflict: "analysis_id,path,model,prompt_id" },
  );
  if (error) throw new Error(`Could not store the role: ${error.message}`);
}

function firstRow(data: unknown): Record<string, unknown> | null {
  if (!Array.isArray(data) || data.length === 0) return null;
  const row = data[0];
  if (typeof row !== "object" || row === null) return null;
  return row as Record<string, unknown>;
}
