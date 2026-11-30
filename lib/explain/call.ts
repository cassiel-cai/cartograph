import { traceable } from "langsmith/traceable";
import type OpenAI from "openai";

import { aiClient, MODEL_API_ID, MODEL_VERSION, tracingConfigured } from "../ai/client";
import { scoreShownPaths } from "./paths";

type ChatMessage = { role: "system" | "user"; content: string };

// Thinking is on unless the request turns it off. An explanation is a short
// paragraph, so the call asks for the non-thinking mode.
export async function complete(
  messages: readonly ChatMessage[],
  maxTokens: number,
): Promise<string> {
  const client = aiClient();
  const response = await client.chat.completions.create({
    model: MODEL_API_ID,
    messages: [...messages],
    reasoning_effort: "none",
    max_completion_tokens: maxTokens,
    temperature: 0,
    thinking: { type: "disabled" },
  } as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming);
  const content = response.choices[0]?.message?.content;
  if (typeof content !== "string" || content.trim() === "") {
    throw new Error("The model returned an empty explanation.");
  }
  return content;
}

// The cache read has to happen inside this function. When tracing is on, the
// run is the record of that read, and a hit contains no model call.
// `inputs` is logged on that run. Explanations pass the path tokens the prompt
// actually contained, so a later check can score the trace without guessing.
export async function traced<T>(
  name: string,
  fn: () => Promise<T>,
  inputs: Record<string, unknown> = {},
): Promise<T> {
  if (!tracingConfigured()) return fn();
  // A tracing key can write this run and cannot install a hosted evaluator.
  // The score is written onto the run as it is produced.
  let recorded = inputs;
  const run = traceable(
    async (logged: Record<string, unknown>) => {
      recorded = logged;
      return fn();
    },
    {
      name,
      run_type: "chain",
      metadata: { model: MODEL_VERSION },
      processOutputs(outputs) {
        const shown = stringList(recorded.shownPaths);
        const text = typeof outputs.outputs === "string" ? outputs.outputs : null;
        if (!shown || text === null) return outputs;
        const result = scoreShownPaths(text, shown);
        return {
          ...outputs,
          invented_path: result.score,
          invented_path_comment: result.comment,
        };
      },
    },
  );
  return run(inputs);
}

function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) return null;
  return value;
}
