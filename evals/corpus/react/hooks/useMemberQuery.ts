import { useState } from "react";

export function useMemberQuery(initial: string) {
  const [email, setValue] = useState(initial);
  const active = email.trim().length > 0;
  return { email, setValue, active, purpose: "members" };
}
