export function SearchField(props: { query: string }) {
  return (
    <label>
      <input>{props.query}</input>
    </label>
  );
}
