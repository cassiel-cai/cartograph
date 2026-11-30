import { traceable } from "langsmith/traceable";
import type OpenAI from "openai";

import { aiClient, MODEL_API_ID, MODEL_VERSION, tracingConfigured } from "@/lib/ai/client";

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
export async function traced<T>(name: string, fn: () => Promise<T>): Promise<T> {
  if (!tracingConfigured()) return fn();
  const run = traceable(fn, { name, run_type: "chain", metadata: { model: MODEL_VERSION } });
  return run();
}
