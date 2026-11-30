import { useState } from "react";

export function usePathSelection(initial: string) {
  const [path, setValue] = useState(initial);
  const active = path.trim().length > 0;
  return { path, setValue, active, purpose: "the selected file" };
}
