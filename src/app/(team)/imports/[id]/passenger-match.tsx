"use client";
import { useEffect, useState } from "react";
import { Badge, Button, Field } from "@/components/ui";
import { CustomerPicker } from "@/components/pickers";
import { personCandidates } from "@/actions/imports";
import { genderFromTitle, splitIssuedName } from "@/lib/imports/schema";
import { fdate } from "@/lib/format";
import type { Match } from "./review-types";

export function PassengerMatch({ name, ff, pays, match, onChange, payerMobile, taken }: { name: string; ff: { airline: string; number: string }[]; pays: boolean; match: Match; onChange: (m: Match) => void; payerMobile: string; taken: Match[] }) {
  const [cands, setCands] = useState<Awaited<ReturnType<typeof personCandidates>> | null>(null);
  const split = splitIssuedName(name);
  const asNew = (): Match => ({ kind: "new", first_name: split.first, last_name: split.last, mobile: payerMobile, title: split.title, gender: genderFromTitle(split.title) });
  useEffect(() => {
    if (name.trim().length < 2) { setCands([]); return; }
    const h = setTimeout(() => personCandidates(name).then((c) => {
      setCands(c);
      // nobody on file with a similar name: set them up as a new customer from the ticket (the reviewer can still change it)
      if (c.length === 0 && !match) onChange(asNew());
    }).catch(() => setCands([])), 300);
    return () => clearTimeout(h);
  }, [name]); // eslint-disable-line react-hooks/exhaustive-deps -- searched once per name; a later choice must not search again or be replaced
  const used = (id: string) => taken.some((t) => t?.kind === "existing" && t.id === id);
  return (
    <li className="space-y-2 px-3 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2"><span className="font-mono font-semibold">{name || "(no name yet)"}</span>
        {match?.kind === "existing" && <Badge tone="green">Matched: {match.label}</Badge>}
        {match?.kind === "new" && <Badge tone="blue">New customer</Badge>}
        {pays && <Badge tone="grey">Pays</Badge>}
        {match && <button type="button" className="text-xs link" onClick={() => onChange(null)}>change</button>}
      </div>
      {ff.length > 0 && (
        <p className="text-xs text-muted">Frequent flyer {ff.map((x) => `${x.airline} ${x.number}`.trim()).join(", ")}: {match?.kind === "existing" ? "added to their profile if it isn't there yet" : "saved on the profile"}.</p>
      )}
      {!match && (
        <div className="space-y-2">
          {cands === null ? <p className="text-xs text-muted">Looking for people on file…</p> : cands.length > 0 && (
            <ul className="space-y-1">
              {cands.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 text-[13px]">
                  <span>{c.full_name}</span>
                  <span className="text-xs text-muted">{c.code}{c.dob && ` · born ${fdate(c.dob)}`}{c.passport_name && ` · passport ${c.passport_name}`}{c.family && ` · ${c.family} family`} · {c.why}</span>
                  <Button size="sm" disabled={used(c.id)} onClick={() => onChange({ kind: "existing", id: c.id, label: c.full_name })}>{used(c.id) ? "Already used" : "This person"}</Button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted">Pick only if it is the same person (check date of birth or passport). A shared surname or phone number is not enough.</p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-56 flex-1"><CustomerPicker value={null} onChange={(o) => o && !used(o.id) && onChange({ kind: "existing", id: o.id, label: o.label })} /></div>
            <Button size="sm" onClick={() => onChange(asNew())}>New customer</Button>
          </div>
        </div>
      )}
      {match?.kind === "new" && (
        <div className="grid gap-2 sm:grid-cols-[6rem_1fr_1fr_1fr]">
          <Field label="Title">
            <select className="field" value={match.title} onChange={(e) => onChange({ ...match, title: e.target.value, gender: genderFromTitle(e.target.value) || match.gender })}>
              <option value=""></option>{["Mr", "Mrs", "Ms", "Miss", "Mstr", "Dr"].map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="First name" required><input className="field" value={match.first_name} onChange={(e) => onChange({ ...match, first_name: e.target.value })} /></Field>
          <Field label="Last name"><input className="field" value={match.last_name} onChange={(e) => onChange({ ...match, last_name: e.target.value })} /></Field>
          <Field label="Mobile" hint={!pays && payerMobile && match.mobile === payerMobile ? "Same as the payer's; change it if they have their own." : !match.mobile.trim() ? "Tickets show the agency's number; type the traveller's own." : undefined}>
            <input className="field" inputMode="tel" value={match.mobile} onChange={(e) => onChange({ ...match, mobile: e.target.value })} />
          </Field>
        </div>
      )}
    </li>
  );
}
