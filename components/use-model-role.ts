"use client";

import { classifyFile } from "@/lib/explain/actions";
import type { ClassifyResult, ExplainFailure } from "@/lib/explain/types";
import type { ParseResult } from "@/parser/types";
import { fallbackRole } from "@/parser/taxonomy";
import { useEffect, useState } from "react";

export type ModelRole =
  | { state: "hidden" }
  | { state: "loading" }
  | { state: "ready"; role: string }
  | { state: "error"; error: ExplainFailure; detail?: string };

const pending = new Map<string, Promise<ClassifyResult>>();
const memory = new Map<string, ClassifyResult>();

export function useModelRole(
  analysisId: number,
  result: ParseResult,
  path: string | null,
): ModelRole {
  const file = path ? result.files.find((item) => item.path === path) : undefined;
  const fallback = fallbackRole(result.adapter);
  const active = Boolean(file && fallback && file.role === fallback);
  const key = active && path ? `${analysisId}:${path}` : null;
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!key || !path) return;
    if (memory.has(key)) return;
    let task = pending.get(key);
    if (!task) {
      task = classifyFile(analysisId, path).catch((error: unknown) => ({
        ok: false as const,
        error: "model" as const,
        detail: error instanceof Error ? error.message : String(error),
      }));
      pending.set(key, task);
    }
    let cancel = false;
    task.then((classified) => {
      memory.set(key, classified);
      pending.delete(key);
      if (!cancel) setVersion((value) => value + 1);
    });
    return () => {
      cancel = true;
    };
  }, [key, analysisId, path]);

  if (!key) return { state: "hidden" };
  const stored = version >= 0 ? memory.get(key) : undefined;
  if (!stored) return { state: "loading" };
  if (!stored.ok) return { state: "error", error: stored.error, detail: stored.detail };
  return { state: "ready", role: stored.role };
}
