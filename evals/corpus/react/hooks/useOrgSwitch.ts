import { useState } from "react";

export function useOrgSwitch(initial: string) {
  const [orgId, setValue] = useState(initial);
  const active = orgId.trim().length > 0;
  return { orgId, setValue, active, purpose: "the active organization" };
}
