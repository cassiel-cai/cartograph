import { wrapOpenAI } from "langsmith/wrappers";
import OpenAI from "openai";

// DeepSeek's callable name is an alias they move. The pricing page names the
// build behind deepseek-flash on the day this was pinned. The cache stores
// this build, not the alias, so a later build does not reuse these rows.
export const MODEL_VERSION = "DeepSeek-V4.1-Flash-1017";
export const MODEL_API_ID = "deepseek-flash";

const BASE_URL = "https://api.deepseek.com";

type AiClient = ReturnType<typeof wrapOpenAI<OpenAI>>;

let client: AiClient | OpenAI | null = null;

export function tracingConfigured(): boolean {
  return (
    process.env.LANGSMITH_TRACING === "true" &&
    Boolean(process.env.LANGSMITH_API_KEY)
  );
}

// The only place a model client is constructed. Tracing wraps it when the
// LangSmith key is present, and a missing key still returns a client that
// can call the model.
export function aiClient(): OpenAI {
  if (client) return client;
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Missing DEEPSEEK_API_KEY. Set it in .env.local and restart the process.",
    );
  }
  const raw = new OpenAI({ apiKey, baseURL: BASE_URL });
  client = tracingConfigured() ? wrapOpenAI(raw) : raw;
  return client;
}
