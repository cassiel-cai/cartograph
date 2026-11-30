"use server";

import type { Locale } from "@/lib/locale";

import { classifyFile as classify, explainSubject as explain } from "./run";
import type { ClassifyResult, ExplainResult } from "./types";

export async function explainSubject(
  analysisId: number,
  kind: "file" | "folder",
  path: string,
  locale: Locale,
): Promise<ExplainResult> {
  return explain(analysisId, kind, path, locale);
}

export async function classifyFile(
  analysisId: number,
  path: string,
): Promise<ClassifyResult> {
  return classify(analysisId, path);
}
