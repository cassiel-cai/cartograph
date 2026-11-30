import type { Messages } from "@/lib/messages";

import type { ExplainFailure } from "./types";

export function failureText(
  copy: Messages,
  error: ExplainFailure,
  detail?: string,
): string {
  const known: Record<ExplainFailure, string> = {
    "missing-key": copy.explainMissingKey,
    "not-found": copy.explainNotFound,
    unreadable: copy.explainUnreadable,
    "hash-mismatch": copy.explainHash,
    "too-long": copy.explainTooLong,
    source: copy.explainSource,
    model: copy.explainModel,
    role: copy.explainRole,
  };
  return detail ? `${known[error]} ${detail}` : known[error];
}
