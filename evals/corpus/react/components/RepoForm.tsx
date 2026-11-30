export function RepoForm(props: { url: string }) {
  return (
    <form>
      <input>{props.url}</input>
    </form>
  );
}
