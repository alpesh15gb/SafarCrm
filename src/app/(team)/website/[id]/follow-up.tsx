"use client";
import { useState, useTransition } from "react";
import { updateWebsiteVisitor } from "@/actions/website";
import { Button } from "@/components/ui";

/** Status, assignee and a private note for following up a website visitor. */
export function FollowUp({ id, version, status, assignedTo, note, team }: { id: string; version: number; status: string; assignedTo: string | null; note: string; team: { id: string; full_name: string }[] }) {
  const [state, setState] = useState({ version, status, assignedTo: assignedTo ?? "", note });
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    const result = await updateWebsiteVisitor({ id, version: state.version, status: state.status, assignedTo: state.assignedTo || null, note: state.note });
    if (result.ok) { setState((s) => ({ ...s, version: result.data!.version })); setMessage("Saved."); } else setMessage(result.error);
  });
  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium">Status
        <select className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm" value={state.status} onChange={(e) => setState({ ...state, status: e.target.value })}>
          <option value="NEW">New</option><option value="FOLLOWING_UP">Following up</option><option value="DONE">Done</option>
        </select>
      </label>
      <label className="block text-sm font-medium">Assigned to
        <select className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm" value={state.assignedTo} onChange={(e) => setState({ ...state, assignedTo: e.target.value })}>
          <option value="">Nobody yet</option>
          {team.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium">Note
        <textarea className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm" rows={3} maxLength={2000} value={state.note} onChange={(e) => setState({ ...state, note: e.target.value })} placeholder="Called back, sent quote…" />
      </label>
      <div className="flex items-center gap-3"><Button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save"}</Button>{message && <span className="text-sm text-muted" role="status">{message}</span>}</div>
    </div>
  );
}
