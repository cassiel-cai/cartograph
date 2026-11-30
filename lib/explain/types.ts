export type ExplainFailure =
  | "missing-key"
  | "not-found"
  | "unreadable"
  | "hash-mismatch"
  | "too-long"
  | "source"
  | "model"
  | "role";

export type Freshness =
  | { state: "current" }
  | { state: "stale"; fileChanged: boolean }
  | { state: "unknown" };

export type ExplainResult =
  | { ok: true; body: string; fresh: Freshness }
  | { ok: false; error: ExplainFailure; detail?: string };

export type ClassifyResult =
  | { ok: true; role: string }
  | { ok: false; error: ExplainFailure; detail?: string };
