import { useState } from "react";

export function useInvoiceFilter(initial: string) {
  const [query, setValue] = useState(initial);
  const active = query.trim().length > 0;
  return { query, setValue, active, purpose: "the invoice list" };
}
