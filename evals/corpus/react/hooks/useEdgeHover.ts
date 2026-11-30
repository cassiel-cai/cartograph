import { useState } from "react";

export function useEdgeHover(initial: string) {
  const [edge, setValue] = useState(initial);
  const active = edge.trim().length > 0;
  return { edge, setValue, active, purpose: "the hovered edge" };
}
