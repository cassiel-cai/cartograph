import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { FILE_PROMPT_ID, FOLDER_PROMPT_ID, filePrompt, folderPrompt } from "../lib/explain/prompt";
import { pathTokens, scoreShownPaths } from "../lib/explain/paths";
import { sourceAtCommit } from "../lib/explain/source";
import { fileSubject, folderSubject } from "../lib/explain/subject";
import { parseResultFromGraph } from "../lib/map/stored";
import type { ParseResult } from "../parser/types";
import { loadEnv } from "./env";

const FAKE_FILE = "not-a-real-file.ts";

function proveFixture(): void {
  const shown = pathTokens("Paths you may name:\n- components/map-canvas.tsx");
  const clean = "This file draws the map in `components/map-canvas.tsx`.";
  const cleanScore = scoreShownPaths(clean, shown);
  if (cleanScore.score !== 1) {
    throw new Error(`Fixture explanation should score 1. ${cleanScore.comment}`);
  }
  const spliced = `${clean}\nIt also reads ${FAKE_FILE}.`;
  const caught = scoreShownPaths(spliced, shown);
  if (!caught.invented.includes(FAKE_FILE)) {
    throw new Error(`Spliced filename was not caught. ${caught.comment}`);
  }
  const prose = scoreShownPaths("Node.js runs it, and/or the worker does.", shown);
  if (prose.score !== 1) {
    throw new Error(`Ordinary prose was scored as a path. ${prose.comment}`);
  }
}

async function main(): Promise<void> {
  loadEnv();
  proveFixture();
  const rows = await recentExplanations();
  if (process.argv.includes("--splice")) {
    const sample = rows[0];
    if (!sample) {
      process.stdout.write(
        `No stored explanation to splice. The fixture check caught ${FAKE_FILE}.\n`,
      );
      return;
    }
    const spliced = `${sample.text}\nIt also reads ${FAKE_FILE}.`;
    const result = scoreShownPaths(spliced, sample.shown);
    if (!result.invented.includes(FAKE_FILE)) {
      throw new Error(`Spliced filename was not caught in explanation ${sample.id}. ${result.comment}`);
    }
    process.stdout.write(
      `Spliced ${FAKE_FILE} into ${sample.kind} ${sample.path} (${sample.id}). Caught it.\n`,
    );
    process.stdout.write(`${result.comment}\n`);
    return;
  }
  if (rows.length === 0) {
    throw new Error(
      "No stored explanation could be scored. Explain a file, then run this again.",
    );
  }
  const clean = rows.filter((row) => row.score === 1).length;
  const percent = ((clean / rows.length) * 100).toFixed(1);
  process.stdout.write(
    `Invented path: ${clean}/${rows.length} (${percent}%) explanations named only paths the model was shown.\n`,
  );
  for (const row of rows) {
    if (row.score === 1) continue;
    process.stdout.write(`\n${row.kind} ${row.path} (${row.id})\n${row.comment}\n`);
  }
}

type Scored = {
  id: number;
  kind: string;
  path: string;
  score: number;
  comment: string;
  text: string;
  shown: string[];
};

async function recentExplanations(): Promise<Scored[]> {
  const client = database();
  const { data, error } = await client
    .from("explanations")
    .select("id, analysis_id, subject_kind, subject_path, locale, prompt_id, body")
    .order("id", { ascending: false })
    .limit(20);
  if (error) throw new Error(`Could not read explanations: ${error.message}`);
  const explanations = (data ?? []).map(asRecord);
  const graphs = new Map<number, ParseResult>();
  const scored: Scored[] = [];
  const skipped: string[] = [];
  for (const row of explanations) {
    const id = readNumber(row.id, "explanation id");
    const analysisId = readNumber(row.analysis_id, "analysis id");
    const kind = readString(row.subject_kind);
    const path = readString(row.subject_path);
    const locale = readString(row.locale);
    const promptId = readString(row.prompt_id);
    const body = readString(row.body);
    if (!kind || !path || !body || (locale !== "en" && locale !== "zh")) {
      skipped.push(`${id ?? "?"} missing fields`);
      continue;
    }
    if (kind === "file" && promptId !== FILE_PROMPT_ID) continue;
    if (kind === "folder" && promptId !== FOLDER_PROMPT_ID) continue;
    if (kind !== "file" && kind !== "folder") continue;
    if (analysisId === null || id === null) continue;
    let result = graphs.get(analysisId);
    if (!result) {
      result = await loadGraph(client, analysisId);
      graphs.set(analysisId, result);
    }
    const shown = await shownPaths(client, result, analysisId, kind, path, locale);
    if (!shown.ok) {
      skipped.push(`${kind} ${path}: ${shown.reason}`);
      continue;
    }
    const resultScore = scoreShownPaths(body, shown.paths);
    scored.push({
      id,
      kind,
      path,
      score: resultScore.score,
      comment: resultScore.comment,
      text: body,
      shown: shown.paths,
    });
  }
  if (scored.length === 0 && skipped.length > 0) {
    throw new Error(`No explanation was scored.\n${skipped.join("\n")}`);
  }
  if (skipped.length > 0) {
    process.stdout.write(`Skipped ${skipped.length}:\n${skipped.join("\n")}\n`);
  }
  return scored;
}

async function shownPaths(
  client: SupabaseClient,
  result: ParseResult,
  analysisId: number,
  kind: "file" | "folder",
  path: string,
  locale: "en" | "zh",
): Promise<{ ok: true; paths: string[] } | { ok: false; reason: string }> {
  if (kind === "folder") {
    const subject = folderSubject(result, path);
    if (!subject) return { ok: false, reason: "folder is not in the stored map" };
    const prompt = folderPrompt(subject, locale);
    return { ok: true, paths: pathTokens(`${prompt.system}\n${prompt.user}`) };
  }
  const subject = fileSubject(result, path);
  if (!subject) return { ok: false, reason: "file is not in the stored map" };
  const analysis = await loadAnalysis(client, analysisId);
  if (!analysis.commitSha) return { ok: false, reason: "analysis has no commit" };
  const source = await sourceAtCommit(analysis.repositoryUrl, analysis.commitSha, path);
  if (!source.ok) return { ok: false, reason: source.detail ?? source.error };
  if (source.hash !== subject.hash) {
    return { ok: false, reason: "file bytes no longer match the analysis" };
  }
  const prompt = filePrompt(subject, source.text, locale);
  return { ok: true, paths: pathTokens(`${prompt.system}\n${prompt.user}`) };
}

async function loadAnalysis(
  client: SupabaseClient,
  id: number,
): Promise<{ repositoryUrl: string; commitSha: string | null }> {
  const { data, error } = await client
    .from("analyses")
    .select("repository_url, commit_sha")
    .eq("id", id)
    .limit(1);
  if (error) throw new Error(`Could not read analysis ${id}: ${error.message}`);
  const row = asRecord((data ?? [])[0]);
  const repositoryUrl = readString(row.repository_url);
  if (!repositoryUrl) throw new Error(`Analysis ${id} has no repository URL.`);
  const commit = row.commit_sha;
  return { repositoryUrl, commitSha: typeof commit === "string" ? commit : null };
}

async function loadGraph(client: SupabaseClient, id: number): Promise<ParseResult> {
  const { data, error } = await client
    .from("analyses")
    .select(
      "repository_url, adapter, parse_version, files_found, files_parsed, files_skipped, folder_count, edge_count, imports_seen, imports_resolved, imports_external, imports_excluded, imports_unresolved, reexports_found, reexports_resolved, state",
    )
    .eq("id", id)
    .limit(1);
  if (error) throw new Error(`Could not read analysis ${id}: ${error.message}`);
  const analysis = asRecord((data ?? [])[0]);
  if (analysis.state !== "complete") {
    throw new Error(`Analysis ${id} is not complete.`);
  }
  const [files, edges, exclusions, routes, imports] = await Promise.all([
    pages(client, "files", id, "path, folder, module, role, line_count, content_hash, fan_in, fan_out, skip_reason"),
    pages(client, "edges", id, "from_path, to_path, kind, specifier, type_only"),
    pages(client, "exclusions", id, "path, reason"),
    pages(client, "routes", id, "method, pattern, file_path, line"),
    pages(client, "imports", id, "from_path, specifier, kind, type_only, status, line, target, reason"),
  ]);
  return parseResultFromGraph({
    repository_url: analysis.repository_url,
    adapter: analysis.adapter,
    parse_version: analysis.parse_version,
    files_found: analysis.files_found,
    files_parsed: analysis.files_parsed,
    files_skipped: analysis.files_skipped,
    folder_count: analysis.folder_count,
    edge_count: analysis.edge_count,
    imports_seen: analysis.imports_seen,
    imports_resolved: analysis.imports_resolved,
    imports_external: analysis.imports_external,
    imports_excluded: analysis.imports_excluded,
    imports_unresolved: analysis.imports_unresolved,
    reexports_found: analysis.reexports_found,
    reexports_resolved: analysis.reexports_resolved,
    files: files.map((file) => ({
      path: file.path,
      folder: file.folder,
      module: file.module,
      role: file.role,
      lines: file.line_count,
      hash: file.content_hash,
      fan_in: file.fan_in,
      fan_out: file.fan_out,
      skip_reason: file.skip_reason,
    })),
    edges: edges.map((edge) => ({
      from: edge.from_path,
      to: edge.to_path,
      kind: edge.kind,
      specifier: edge.specifier,
      type_only: edge.type_only,
    })),
    exclusions: exclusions.map((row) => ({ path: row.path, reason: row.reason })),
    routes: routes.map((route) => ({
      method: route.method,
      pattern: route.pattern,
      file: route.file_path,
      line: route.line,
    })),
    imports: imports.map((item) => ({
      from: item.from_path,
      specifier: item.specifier,
      kind: item.kind,
      type_only: item.type_only,
      status: item.status,
      line: item.line,
      target: item.target,
      reason: item.reason,
    })),
  });
}

// The secret key bypasses row level security. This script is not the app.
function database(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY. Set them in .env.local.",
    );
  }
  return createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function pages(
  client: SupabaseClient,
  table: "files" | "edges" | "exclusions" | "routes" | "imports",
  analysisId: number,
  columns: string,
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await client
      .from(table)
      .select(columns)
      .eq("analysis_id", analysisId)
      .range(from, from + size - 1);
    if (error) throw new Error(`Could not read ${table} for analysis ${analysisId}: ${error.message}`);
    const batch = (data ?? []).map(asRecord);
    rows.push(...batch);
    if (batch.length < size) return rows;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("A stored row was not an object.");
  }
  return value as Record<string, unknown>;
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function readNumber(value: unknown, label: string): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (value === null || value === undefined) return null;
  throw new Error(`${label} was not an integer.`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
