export function CommitNote(props: { sha: string }) {
  return (
    <p>
      <code>{props.sha}</code>
    </p>
  );
}
