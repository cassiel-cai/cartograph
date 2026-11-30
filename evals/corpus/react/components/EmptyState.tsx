export function EmptyState(props: { reason: string }) {
  return (
    <div>
      <p>{props.reason}</p>
    </div>
  );
}
