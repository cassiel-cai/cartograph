import { useState } from "react";

export function useRepoUrl(initial: string) {
  const [url, setValue] = useState(initial);
  const active = url.trim().length > 0;
  return { url, setValue, active, purpose: "the repository field" };
}
