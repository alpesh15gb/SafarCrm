"use client";
import { useState } from "react";
import { Badge, Button, Card, Field, Table, cx } from "@/components/ui";
import { Confirm, CopyButton, Dialog, useAction } from "@/components/client";
import { createStaff, deactivateStaff, reactivateStaff, resetStaffPassword } from "@/actions/settings";

type U = { id: string; full_name: string; email: string | null; role: string; active: boolean; can_see_profit: boolean; can_see_all_cases: boolean; created_at: string; open_cases: number };

export function UsersTab({ users, meId }: { users: U[]; meId: string }) {
  const { run, pending } = useAction();
  const [add, setAdd] = useState(false);
  const [nu, setNu] = useState({ full_name: "", email: "", phone: "" });
  const [pw, setPw] = useState<{ name: string; email: string; password: string } | null>(null);
  const [deact, setDeact] = useState<U | null>(null);
  return (
    <div className="space-y-4">
      <Card title="Team" action={<Button size="sm" variant="primary" onClick={() => setAdd(true)}>Add staff login</Button>} pad={false}>
        <Table head={["Name", "Role", "Financial access", "Case and customer access", "Open cases", "Status", ""]}>
          {users.map((u) => (
            <tr key={u.id} className={cx(!u.active && "text-muted")}>
              <td data-label="Name">{u.full_name}<div className="text-xs text-muted">{u.email}</div></td>
              <td data-label="Role">{u.role === "boss" ? "Boss" : "Staff"}</td>
              <td data-label="Financial access">{u.role === "boss" ? "Full" : "Restricted"}</td>
              <td data-label="Case and customer access">All</td>
              <td data-label="Open cases">{u.open_cases}</td>
              <td data-label="Status"><Badge tone={u.active ? "green" : "grey"}>{u.active ? "Active" : "Deactivated"}</Badge></td>
              <td data-label="">
                {u.id !== meId && (
                  <span className="flex justify-end gap-1">
                    <Button size="sm" onClick={() => run(() => resetStaffPassword(u.id), { then: (r) => setPw({ name: u.full_name, email: u.email ?? "", password: (r.data as { password: string }).password }) })}>Reset password</Button>
                    {u.active ? <Button size="sm" variant="danger" onClick={() => setDeact(u)}>Deactivate</Button>
                      : <Button size="sm" onClick={() => run(() => reactivateStaff(u.id))}>Reactivate</Button>}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
      <p className="text-[13px] text-muted">Staff can view and edit all cases and customer profiles. Financial access and deletion are reserved for the owner.</p>
      <Dialog open={add} onClose={() => setAdd(false)} title="Add staff login"
        footer={<><Button onClick={() => setAdd(false)}>Cancel</Button><Button variant="primary" disabled={pending}
          onClick={() => run(() => createStaff(nu), { then: (r) => { setAdd(false); setPw({ name: nu.full_name, email: nu.email, password: (r.data as { password: string }).password }); setNu({ full_name: "", email: "", phone: "" }); } })}>Create login</Button></>}>
        <div className="space-y-3">
          <Field label="Full name" required><input className="field" value={nu.full_name} onChange={(e) => setNu({ ...nu, full_name: e.target.value })} /></Field>
          <Field label="Email (used to log in)" required><input className="field" type="email" value={nu.email} onChange={(e) => setNu({ ...nu, email: e.target.value })} /></Field>
          <Field label="Mobile"><input className="field" value={nu.phone} onChange={(e) => setNu({ ...nu, phone: e.target.value })} /></Field>
        </div>
      </Dialog>
      <Dialog open={!!pw} onClose={() => setPw(null)} title="Temporary password" footer={<Button variant="primary" onClick={() => setPw(null)}>Done</Button>}>
        {pw && <div className="space-y-2 text-sm"><p>Give these to {pw.name}. They&apos;ll choose their own password when they first log in.</p>
          <div className="rounded-lg bg-gray-50 p-3">Login: <b>{pw.email}</b><br />Password: <b className="font-mono">{pw.password}</b> <CopyButton text={pw.password} /></div></div>}
      </Dialog>
      <Confirm open={!!deact} onClose={() => setDeact(null)} title={`Deactivate ${deact?.full_name}?`} confirmLabel="Deactivate" pending={pending}
        text={`They will no longer be able to log in. Their ${deact?.open_cases ?? 0} open case(s) and open tasks move to you.`}
        onConfirm={() => deact && run(() => deactivateStaff(deact.id), { then: () => setDeact(null) })} />
    </div>
  );
}
