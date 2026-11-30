import { useState } from "react";

export function useCommitPoll(initial: string) {
  const [sha, setValue] = useState(initial);
  const active = sha.trim().length > 0;
  return { sha, setValue, active, purpose: "the latest commit" };
}
