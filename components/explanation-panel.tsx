"use client";

import { ExplanationBody } from "@/components/explanation-body";
import { useLocale } from "@/components/locale-provider";
import { explainSubject } from "@/lib/explain/actions";
import { failureText } from "@/lib/explain/failure";
import type { ExplainResult, Freshness } from "@/lib/explain/types";
import { LOCALES, type Locale } from "@/lib/locale";
import { messagesFor, type Messages } from "@/lib/messages";
import { rerunAnalysis, type StartState } from "@/lib/pipeline/start";
import { useEffect, useState, useTransition } from "react";
import { useActionState } from "react";

const initial: StartState = { error: null };

type Saved = { body: string; fresh: Freshness };

// The pane unmounts this panel when the selection clears. The text has to
// outlive that, or coming back would ask for the same explanation again.
const kept = new Map<string, Saved>();
const inflight = new Map<string, Promise<ExplainResult>>();

function cacheKey(analysisId: number, locale: Locale, kind: string, path: string) {
  return `${analysisId}:${locale}:${kind}:${path}`;
}

export function ExplanationPanel({
  analysisId,
  kind,
  path,
  paths,
  onSelectFile,
}: {
  analysisId: number;
  kind: "file" | "folder";
  path: string;
  paths: readonly string[];
  onSelectFile: (path: string) => void;
}) {
  const locale = useLocale();
  const copy = messagesFor(locale);
  const key = cacheKey(analysisId, locale, kind, path);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<{ key: string; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [rerunState, rerun, rerunning] = useActionState(
    rerunAnalysis.bind(null, analysisId),
    initial,
  );
  const current = version >= 0 ? kept.get(key) : undefined;
  const shownError = error?.key === key ? error.text : null;
  const filling =
    !current &&
    !shownError &&
    LOCALES.some((item) => item !== locale && kept.has(cacheKey(analysisId, item, kind, path)));
  const busy = pending || filling;

  // A language switch looks up the other cached explanation. A miss is filled
  // once, and only when this subject was already explained in some language.
  useEffect(() => {
    if (kept.has(key)) return;
    const seen = LOCALES.some(
      (item) => item !== locale && kept.has(cacheKey(analysisId, item, kind, path)),
    );
    if (!seen) return;

    let task = inflight.get(key);
    if (!task) {
      task = explainSubject(analysisId, kind, path, locale).catch((error: unknown) => ({
        ok: false as const,
        error: "model" as const,
        detail: error instanceof Error ? error.message : String(error),
      }));
      inflight.set(key, task);
    }
    let cancel = false;
    start(async () => {
      const result = await task;
      inflight.delete(key);
      if (result.ok) kept.set(key, { body: result.body, fresh: result.fresh });
      if (cancel) return;
      if (!result.ok) {
        setError({ key, text: failureText(messagesFor(locale), result.error, result.detail) });
        return;
      }
      setVersion((value) => value + 1);
    });
    return () => {
      cancel = true;
    };
  }, [key, version, analysisId, kind, path, locale, start]);

  function onExplain() {
    setError(null);
    start(async () => {
      const result = await explainSubject(analysisId, kind, path, locale);
      if (!result.ok) {
        setError({ key, text: failureText(copy, result.error, result.detail) });
        return;
      }
      kept.set(key, { body: result.body, fresh: result.fresh });
      setVersion((value) => value + 1);
    });
  }

  return (
    <div className="px-3 py-3">
      <button
        type="button"
        className="flex w-full items-center justify-center gap-1.5 border border-border bg-background px-2 py-1 disabled:opacity-70"
        disabled={busy}
        aria-busy={busy}
        onClick={onExplain}
      >
        {busy ? <Spinner /> : null}
        {busy ? copy.explaining : copy.explain}
      </button>
      {shownError ? <p className="pt-2 text-muted">{shownError}</p> : null}
      {current ? (
        <div className="pt-3">
          <FreshnessNote fresh={current.fresh} copy={copy} action={rerun} pending={rerunning} error={rerunState.error} />
          <ExplanationBody body={current.body} paths={paths} onSelectFile={onSelectFile} />
        </div>
      ) : busy ? null : (
        <p className="pt-2 text-muted">{copy.explanationEmpty}</p>
      )}
    </div>
  );
}

function FreshnessNote({
  fresh,
  copy,
  action,
  pending,
  error,
}: {
  fresh: Freshness;
  copy: Messages;
  action: (payload: FormData) => void;
  pending: boolean;
  error: string | null;
}) {
  if (fresh.state === "current") return null;
  const text =
    fresh.state === "unknown"
      ? copy.explanationUnchecked
      : fresh.fileChanged
        ? copy.explanationFileChanged
        : copy.explanationRepoMoved;
  return (
    <div className="mb-3 border border-border px-2 py-2">
      <p>{text}</p>
      {fresh.state === "stale" ? (
        <form action={action} className="pt-2">
          <button
            type="submit"
            disabled={pending}
            aria-busy={pending}
            className="border border-border bg-background px-2 py-1 disabled:opacity-70"
          >
            {pending ? copy.rerunning : copy.rerun}
          </button>
        </form>
      ) : null}
      {error ? <p className="pt-2 text-muted">{error}</p> : null}
    </div>
  );
}

function Spinner() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      aria-hidden="true"
      className="animate-spin motion-reduce:animate-none"
    >
      <circle cx="6" cy="6" r="4.25" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
      <path d="M6 1.75a4.25 4.25 0 0 1 4.25 4.25" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
