"use client";
import { useDirectory } from "@/components/admin/useDirectory";
import { Button, ErrorText, input, Table } from "@/components/ui";
import { useAuth } from "@/lib/client/auth";
import { ROLES, type Role, type UserProfile } from "@/lib/shared/types";

export default function Personnel() {
  const { profile } = useAuth();
  const { list, update } = useDirectory("staff");
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Personnel</h1>
      <p className="text-sm text-stone-600">To hire someone, find them under Clients and change their role.</p>
      <ErrorText error={list.error ?? update.error} />
      <Table head={["Name", "Role", "Shift", "Assigned orders", "Status", ""]}>
        {list.data?.users.map((u) => {
          const self = u.uid === profile!.uid;
          return (
            <tr key={u.uid}>
              <td>{u.displayName}<p className="text-xs text-stone-500">{u.email}</p></td>
              <td>
                <select aria-label="Role" className={input} disabled={self} value={u.role} onChange={(e) => {
                  const role = e.target.value as Role;
                  if (window.confirm(`Change ${u.email} to ${role}?`)) update.mutate({ uid: u.uid, patch: { role } });
                }}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select>
              </td>
              <td>
                <select aria-label="Shift" className={input} value={u.shift} onChange={(e) => update.mutate({ uid: u.uid, patch: { shift: e.target.value as UserProfile["shift"] } })}>
                  {["off", "morning", "afternoon", "evening"].map((s) => <option key={s}>{s}</option>)}
                </select>
              </td>
              <td>{u.assignedOrders}</td>
              <td>{u.disabled ? "Disabled" : "Active"}</td>
              <td><Button variant={u.disabled ? "ghost" : "danger"} disabled={self} onClick={() => update.mutate({ uid: u.uid, patch: { disabled: !u.disabled } })}>{u.disabled ? "Enable" : "Disable"}</Button></td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}
