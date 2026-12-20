"use client";

import { useEffect, useState } from "react";
import { queryString, useApi } from "@/components/console/api";
import { Field, Input, Loaded, Select } from "@/components/console/kit";
import { ROLE_LABEL } from "@/modules/access/rules";

// A manager says yes with their own PIN, on the till of the person asking. `value` is
// { approverId, pin }. `cap` is what they approve: "till.discount.over" or "till.void".
export default function ManagerApproval({ branchId, cap, value, onChange }) {
  const people = useApi(`/api/pos/approvers${queryString({ branchId, for: cap })}`);
  const [approverId, setApprover] = useState(value.approverId || "");
  const only = people.data?.approvers.length === 1 ? people.data.approvers[0].id : "";
  useEffect(() => { if (only && !approverId) { setApprover(only); onChange({ approverId: only, pin: "" }); } }, [only, approverId, onChange]);

  return (
    <div className="rounded-2xl bg-accent-tint p-4">
      <p className="text-sm font-bold">A manager has to approve this</p>
      <Loaded of={people}>
        {({ approvers }) => !approvers.length
          ? <p className="mt-1 text-sm text-muted">Nobody at this outlet has set an approval PIN yet. A manager sets theirs under Team.</p>
          : (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label="Manager">
                <Select value={approverId} onChange={(e) => { setApprover(e.target.value); onChange({ approverId: e.target.value, pin: value.pin || "" }); }}>
                  <option value="">Choose</option>
                  {approvers.map((a) => <option key={a.id} value={a.id}>{a.name} ({ROLE_LABEL[a.role] || a.role})</option>)}
                </Select>
              </Field>
              <Field label="Their PIN">
                <Input type="password" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={value.pin || ""} onChange={(e) => onChange({ approverId, pin: e.target.value.replace(/\D/g, "") })} />
              </Field>
            </div>
          )}
      </Loaded>
    </div>
  );
}
