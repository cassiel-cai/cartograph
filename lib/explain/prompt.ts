import type { Locale } from "@/lib/locale";

import type { FolderSubject, FileSubject } from "./subject";

export const FILE_PROMPT_ID = "file-1";
export const FOLDER_PROMPT_ID = "folder-1";
export const ROLE_PROMPT_ID = "role-1";

export const CLASSIFIED_ROLES = [
  "service",
  "repository",
  "model",
  "util",
  "config",
  "component",
  "hook",
] as const;

export type ClassifiedRole = (typeof CLASSIFIED_ROLES)[number];

const FORMAT =
  'Formatting you may use: inline code in single backticks, bold as **text**, and bullet lines that start with "- ". Do not use headings.';

export function filePrompt(
  subject: FileSubject,
  source: string,
  locale: Locale,
): { system: string; user: string } {
  const names = [subject.path, ...subject.imports, ...subject.importedBy];
  return {
    system: [
      "You explain a single source file to a developer who has not read it.",
      "You are given its source and the repository paths of its neighbours.",
      "Name only paths from that list. Do not infer a connection that is not in the list, and do not follow an import past it.",
      "Write a short explanation of what this file does among those neighbours.",
      languageLine(locale),
      FORMAT,
    ].join(" "),
    user: [
      `File: ${subject.path}`,
      "Imports:",
      list(subject.imports),
      "Imported by:",
      list(subject.importedBy),
      "Paths you may name:",
      list(unique(names)),
      "Source:",
      source,
    ].join("\n"),
  };
}

export function folderPrompt(
  subject: FolderSubject,
  locale: Locale,
): { system: string; user: string } {
  const names = [
    subject.path,
    ...subject.files.map((file) => file.path),
    ...subject.imports,
    ...subject.importedBy,
  ];
  const inside = subject.files.map(
    (file) => `${file.path}  ${file.role}  ${file.lines}`,
  );
  return {
    system: [
      "You explain a folder, not one file inside it.",
      "Say what is in the folder and why other files point at it.",
      "A summary of a single file is the wrong answer.",
      "Name only paths from the lists you are given. Do not infer any other connection, and do not walk past those lists.",
      languageLine(locale),
      FORMAT,
    ].join(" "),
    user: [
      `Folder: ${subject.path}`,
      "Files inside (path, role given by convention, lines):",
      list(inside),
      "Files outside this folder that it imports:",
      list(subject.imports),
      "Files outside this folder that import it:",
      list(subject.importedBy),
      "Paths you may name:",
      list(unique(names)),
    ].join("\n"),
  };
}

export function rolePrompt(path: string, source: string): { system: string; user: string } {
  return {
    system: [
      "You label one source file.",
      `Reply with exactly one of these words and nothing else: ${CLASSIFIED_ROLES.join(", ")}.`,
      "Do not answer page, route, or controller. Those are decided by convention, not by you.",
      "Do not explain the choice.",
    ].join(" "),
    user: [`File: ${path}`, "Source:", source].join("\n"),
  };
}

export function readRole(content: string): ClassifiedRole | null {
  const word = content
    .trim()
    .toLowerCase()
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/[.。]+$/g, "");
  return CLASSIFIED_ROLES.find((role) => role === word) ?? null;
}

export function answerText(content: string): string {
  return content.replace(/^<think>[\s\S]*?<\/think>\s*/, "").trim();
}

function languageLine(locale: Locale): string {
  return locale === "zh" ? "Write in Chinese." : "Write in English.";
}

function list(items: readonly string[]): string {
  if (items.length === 0) return "(none)";
  return items.map((item) => `- ${item}`).join("\n");
}

function unique(items: readonly string[]): string[] {
  return [...new Set(items)];
}
