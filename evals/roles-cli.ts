import path from "node:path";

import { complete } from "../lib/explain/call";
import { answerText, readRole, rolePrompt } from "../lib/explain/prompt";
import { loadEnv } from "./env";
import { heldOutFiles } from "./roles";

// The directory name is how convention decided the role. The prompt still uses
// the production wording, but the path is replaced so the label is not in it.
async function main(): Promise<void> {
  loadEnv();
  if (!process.env.DEEPSEEK_API_KEY) {
    throw new Error("Missing DEEPSEEK_API_KEY. Set it in .env.local.");
  }
  const files = heldOutFiles();
  if (files.length < 30) {
    throw new Error(
      `The held out set has ${files.length} files. Role accuracy needs at least 30 files whose conventional role the classifier is allowed to return.`,
    );
  }
  let correct = 0;
  const misses: string[] = [];
  for (const file of files) {
    const prompt = rolePrompt(`held-out${path.extname(file.path)}`, file.source);
    const word = readRole(
      answerText(
        await complete(
          [
            { role: "system", content: prompt.system },
            { role: "user", content: prompt.user },
          ],
          24,
        ),
      ),
    );
    if (word === file.role) correct += 1;
    else {
      misses.push(
        `${file.root}/${file.path} convention ${file.role}, model ${word ?? "unreadable"}`,
      );
    }
  }
  const percent = ((correct / files.length) * 100).toFixed(1);
  process.stdout.write(`Role accuracy: ${correct}/${files.length} (${percent}%)\n`);
  for (const miss of misses) process.stdout.write(`${miss}\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
