// The previous explanation prompt. It stays here so the application does not
// ship a prompt nothing in the product calls.

export const RETIRED_FILE_PROMPT_ID = "file-0";

export function retiredFilePrompt(
  path: string,
  source: string,
): { system: string; user: string } {
  return {
    system:
      "You explain a single source file to a developer who has not read it. Write a short explanation in English.",
    user: [`File: ${path}`, "Source:", source].join("\n"),
  };
}
