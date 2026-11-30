import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { Client } from "langsmith";
import { evaluate, type ExperimentResultRow } from "langsmith/evaluation";

import { complete } from "../lib/explain/call";
import { pathTokens, scoreShownPaths } from "../lib/explain/paths";
import { FILE_PROMPT_ID, filePrompt } from "../lib/explain/prompt";
import type { FileSubject } from "../lib/explain/subject";
import { detectAdapter } from "../parser/adapters";
import { parseRepository } from "../parser/parse";
import type { ParseResult } from "../parser/types";
import { walk } from "../parser/walk";
import { loadEnv } from "./env";
import { RETIRED_FILE_PROMPT_ID, retiredFilePrompt } from "./retired-prompt";

const DATASET = "explanation-prompts";
const JUDGE_NOTE =
  "Specificity is a model judging whether the explanation is specific enough to be useful. That number is an opinion, not an exact measurement. Invented path is set membership and is exact.";

type PromptExample = {
  path: string;
  source: string;
  imports: string[];
  importedBy: string[];
};

async function main(): Promise<void> {
  loadEnv();
  if (!process.env.DEEPSEEK_API_KEY) {
    throw new Error("Missing DEEPSEEK_API_KEY. Set it in .env.local.");
  }
  const langsmithKey = process.env.LANGSMITH_API_KEY;
  if (!langsmithKey) {
    throw new Error("Missing LANGSMITH_API_KEY. Set it in .env.local.");
  }
  if (langsmithKey.startsWith("lsv2_tr_")) {
    throw new Error(
      "LANGSMITH_API_KEY in .env.local is a tracing key, so it cannot create experiments. Replace it with a LangSmith API key from Settings, API Keys. Use a key that is not a tracing key. That key still traces the app.",
    );
  }
  const examples = loadExamples();
  const client = new Client();
  await syncDataset(client, examples);
  process.stdout.write(`${JUDGE_NOTE}\n`);
  process.stdout.write(`Dataset ${DATASET}, ${examples.length} files, English.\n`);

  const current = await runExperiment(FILE_PROMPT_ID, async (input) => {
    const subject = subjectFrom(input);
    const prompt = filePrompt(subject, input.source, "en");
    const text = await complete(
      [
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ],
      900,
    );
    return {
      text,
      shownPaths: pathTokens(`${prompt.system}\n${prompt.user}`),
    };
  });
  const retired = await runExperiment(RETIRED_FILE_PROMPT_ID, async (input) => {
    const prompt = retiredFilePrompt(input.path, input.source);
    const text = await complete(
      [
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ],
      900,
    );
    return {
      text,
      shownPaths: pathTokens(`${prompt.system}\n${prompt.user}`),
    };
  });

  const currentScores = means(current.rows);
  const retiredScores = means(retired.rows);
  printArm(FILE_PROMPT_ID, current.experimentName, currentScores);
  printArm(RETIRED_FILE_PROMPT_ID, retired.experimentName, retiredScores);
  printDelta("specificity", currentScores.specificity, retiredScores.specificity);
  printDelta("invented path", currentScores.inventedPath, retiredScores.inventedPath);
  const url = await client.getDatasetUrl({ datasetName: DATASET });
  process.stdout.write(`Side by side: ${url}\n`);
}

function loadExamples(): PromptExample[] {
  const root = process.cwd();
  const result = parseRoot(root);
  const examples: PromptExample[] = [];
  for (const file of result.files) {
    const links = neighbours(result, file.path);
    if (links.imports.length + links.importedBy.length === 0) continue;
    const source = fs.readFileSync(path.join(root, file.path), "utf8");
    if (source.length > 8000) continue;
    examples.push({ path: file.path, source, ...links });
  }
  examples.sort((left, right) => left.path.localeCompare(right.path));
  const picked = examples.slice(0, 6);
  if (picked.length < 4) {
    throw new Error(
      `Only ${picked.length} files have a neighbour and a short enough source. The prompt comparison needs at least 4.`,
    );
  }
  return picked;
}

function parseRoot(root: string): ParseResult {
  const candidates = walk(root, []).candidates.map((candidate) => candidate.path);
  return parseRepository(root, detectAdapter(root, candidates));
}

function neighbours(
  result: ParseResult,
  file: string,
): { imports: string[]; importedBy: string[] } {
  const imports = [...new Set(result.edges.filter((edge) => edge.from === file).map((edge) => edge.to))].sort();
  const importedBy = [
    ...new Set(result.edges.filter((edge) => edge.to === file).map((edge) => edge.from)),
  ].sort();
  return { imports, importedBy };
}

function subjectFrom(input: PromptExample): FileSubject {
  return {
    kind: "file",
    path: input.path,
    hash: "",
    imports: input.imports,
    importedBy: input.importedBy,
  };
}

async function syncDataset(client: Client, examples: PromptExample[]): Promise<void> {
  const description = `${JUDGE_NOTE} content ${hashExamples(examples)}`;
  const exists = await client.hasDataset({ datasetName: DATASET });
  if (exists) {
    const dataset = await client.readDataset({ datasetName: DATASET });
    let count = 0;
    for await (const example of client.listExamples({ datasetName: DATASET })) {
      if (example.id) count += 1;
    }
    if (dataset.description === description && count === examples.length) return;
    await client.deleteDataset({ datasetName: DATASET });
  }
  await client.createDataset(DATASET, { description });
  await client.createExamples({
    inputs: examples.map((example) => ({ ...example })),
    outputs: examples.map(() => ({})),
    datasetName: DATASET,
  });
}

function hashExamples(examples: readonly PromptExample[]): string {
  const hash = createHash("sha256");
  for (const example of examples) {
    hash.update(example.path);
    hash.update("\n");
    hash.update(example.source);
    hash.update("\n");
    hash.update(example.imports.join("\n"));
    hash.update("\n");
    hash.update(example.importedBy.join("\n"));
    hash.update("\n");
  }
  return hash.digest("hex").slice(0, 16);
}

type Arm = (input: PromptExample) => Promise<{ text: string; shownPaths: string[] }>;

async function runExperiment(
  promptId: string,
  target: Arm,
): Promise<{ experimentName: string; rows: ExperimentResultRow[] }> {
  const results = await evaluate(
    (input: PromptExample) => target(input),
    {
      data: DATASET,
      experimentPrefix: `prompt-${promptId}`,
      description: `${promptId}. ${JUDGE_NOTE}`,
      maxConcurrency: 2,
      metadata: { promptId },
      evaluators: [inventedPathEvaluator, specificityEvaluator],
    },
  );
  const rows: ExperimentResultRow[] = [];
  for await (const row of results) rows.push(row);
  return { experimentName: results.experimentName, rows };
}

function inventedPathEvaluator(args: {
  outputs: Record<string, unknown>;
}): { key: string; score: number; comment: string } {
  const text = typeof args.outputs.text === "string" ? args.outputs.text : "";
  const shown = Array.isArray(args.outputs.shownPaths)
    ? args.outputs.shownPaths.filter((item): item is string => typeof item === "string")
    : [];
  const result = scoreShownPaths(text, shown);
  return { key: "invented_path", score: result.score, comment: result.comment };
}

async function specificityEvaluator(args: {
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
}): Promise<{ key: string; score: number; comment: string }> {
  const text = typeof args.outputs.text === "string" ? args.outputs.text : "";
  const file = typeof args.inputs.path === "string" ? args.inputs.path : "";
  const imports = listOf(args.inputs.imports);
  const importedBy = listOf(args.inputs.importedBy);
  const raw = await complete(
    [
      {
        role: "system",
        content: [
          "You score whether an explanation is specific enough to be useful to a developer who has not read the file.",
          "You are a model judging another model's writing. Your score is an opinion, not an exact measurement.",
          "Score 1 if it says what the file does with its named neighbours in enough detail to be useful.",
          "Score 0 if it is generic or could describe any file.",
          "Reply with exactly 1 or 0.",
        ].join(" "),
      },
      {
        role: "user",
        content: [
          `File: ${file}`,
          `Imports: ${imports.join(", ") || "(none)"}`,
          `Imported by: ${importedBy.join(", ") || "(none)"}`,
          "Explanation:",
          text,
        ].join("\n"),
      },
    ],
    16,
  );
  const answer = raw.trim();
  const score = answer.startsWith("1") ? 1 : answer.startsWith("0") ? 0 : null;
  if (score === null) throw new Error(`The judge did not answer 0 or 1: ${raw}`);
  return {
    key: "specificity",
    score,
    comment: "A model judged specificity. This is not an exact measurement.",
  };
}

function listOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

type Means = { specificity: number; inventedPath: number };

function means(rows: readonly ExperimentResultRow[]): Means {
  return {
    specificity: average(rows, "specificity"),
    inventedPath: average(rows, "invented_path"),
  };
}

function average(rows: readonly ExperimentResultRow[], key: string): number {
  if (rows.length === 0) throw new Error(`Experiment produced no rows for ${key}.`);
  let total = 0;
  for (const row of rows) {
    const score = scoreFor(row, key);
    if (score === null) throw new Error(`Missing ${key} on an experiment row.`);
    total += score;
  }
  return total / rows.length;
}

function scoreFor(row: ExperimentResultRow, key: string): number | null {
  const bag = row.evaluationResults;
  const list = Array.isArray(bag) ? bag : bag.results;
  const found = list.find((item) => item.key === key);
  return typeof found?.score === "number" ? found.score : null;
}

function printArm(promptId: string, experimentName: string, scores: Means): void {
  process.stdout.write(
    `${promptId} (${experimentName}): specificity ${scores.specificity.toFixed(2)}, invented path ${scores.inventedPath.toFixed(2)}\n`,
  );
}

function printDelta(label: string, current: number, retired: number): void {
  const delta = Math.abs(current - retired);
  if (delta === 0) {
    process.stdout.write(`${label}: the two prompts scored the same.\n`);
    return;
  }
  const better = current > retired ? FILE_PROMPT_ID : RETIRED_FILE_PROMPT_ID;
  process.stdout.write(`${label}: ${better} is higher by ${delta.toFixed(2)}.\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
