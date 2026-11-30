import { useState } from "react";

export function useFolderOpen(initial: string) {
  const [id, setValue] = useState(initial);
  const active = id.trim().length > 0;
  return { id, setValue, active, purpose: "which folder is open" };
}
