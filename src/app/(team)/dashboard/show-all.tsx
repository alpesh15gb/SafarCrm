"use client";
import { Children, useState, type ReactNode } from "react";

/** A list that shows its first few rows and opens the rest in place, so the count above it can always be checked. */
export function ShowAll({ children, first, total, noun }: { children: ReactNode; first: number; total: number; noun: string }) {
  const [all, setAll] = useState(false);
  const rows = Children.toArray(children);
  return (
    <>
      <ul className="divide-y divide-line">{all ? rows : rows.slice(0, first)}</ul>
      {total > first && (
        <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className="block w-full border-t border-line px-4 py-2 text-left text-xs link">
          {all ? "Show fewer" : `Show all ${total} ${noun}`}
        </button>
      )}
    </>
  );
}
