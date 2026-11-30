"use client";

import { MapHoverContext } from "@/components/module-node";
import type { Block, Span } from "@/lib/explain/prose";
import { proseBlocks } from "@/lib/explain/prose";
import { useContext, type ReactNode } from "react";

export function ExplanationBody({
  body,
  paths,
  onSelectFile,
}: {
  body: string;
  paths: readonly string[];
  onSelectFile: (path: string) => void;
}) {
  const hover = useContext(MapHoverContext);
  const blocks = proseBlocks(body, paths);
  return (
    <div className="text-[12px] leading-relaxed">
      {blocks.map((block, index) => (
        <BlockView
          key={index}
          block={block}
          onSelectFile={onSelectFile}
          onHoverPath={(path) => hover(path ? { kind: "file", path } : null)}
        />
      ))}
    </div>
  );
}

function BlockView({
  block,
  onSelectFile,
  onHoverPath,
}: {
  block: Block;
  onSelectFile: (path: string) => void;
  onHoverPath: (path: string | null) => void;
}) {
  if (block.kind === "list") {
    return (
      <ul className="mb-2 list-disc pl-4">
        {block.items.map((item, index) => (
          <li key={index}>
            <SpanList spans={item} onSelectFile={onSelectFile} onHoverPath={onHoverPath} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <p className="mb-2">
      <SpanList spans={block.spans} onSelectFile={onSelectFile} onHoverPath={onHoverPath} />
    </p>
  );
}

function SpanList({
  spans,
  onSelectFile,
  onHoverPath,
}: {
  spans: readonly Span[];
  onSelectFile: (path: string) => void;
  onHoverPath: (path: string | null) => void;
}) {
  return spans.map((span, index) => (
    <SpanView key={index} span={span} onSelectFile={onSelectFile} onHoverPath={onHoverPath} />
  ));
}

function SpanView({
  span,
  onSelectFile,
  onHoverPath,
}: {
  span: Span;
  onSelectFile: (path: string) => void;
  onHoverPath: (path: string | null) => void;
}): ReactNode {
  if (span.kind === "text") return span.text;
  if (span.kind === "bold") {
    return (
      <strong className="font-medium">
        <SpanList spans={span.spans} onSelectFile={onSelectFile} onHoverPath={onHoverPath} />
      </strong>
    );
  }
  if (span.path) {
    const path = span.path;
    return (
      <button
        type="button"
        className="cursor-pointer rounded-sm font-mono text-accent hover:bg-accent/15 hover:underline"
        onClick={() => onSelectFile(path)}
        onMouseEnter={() => onHoverPath(path)}
        onMouseLeave={() => onHoverPath(null)}
      >
        {span.text}
      </button>
    );
  }
  return <code className="font-mono">{span.text}</code>;
}
