import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "@/services/api";
import { pageHead } from "@/lib/onus";
import { Modal } from "@/components/common";
import { usePrefs } from "@/components/prefs";
import { PageHead } from "@/components/layout/tabs";
import { GroupWorkspace } from "@/components/groups/group-workspace";
import { useGroupPickers } from "@/components/groups/source-options";
import { useGroups } from "@/components/groups/use-group-polling";

export const Route = createFileRoute("/app/groups")({
  head: () => pageHead("Study Groups"),
  component: Groups,
});
function Groups() {
  const { t } = usePrefs();
  const groups = useGroups();
  const pickers = useGroupPickers();
  const client = useQueryClient();
  const [active, setActive] = useState("");
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState("");
  const create = useMutation({ mutationFn: (v: { n: string; u: string }) => api.createGroup(v.n, v.u), onSuccess: (g) => { setCreating(false); setActive(g.id); client.invalidateQueries({ queryKey: ["groups"] }); } });
  const join = useMutation({ mutationFn: api.joinGroup, onSuccess: (g) => { setCode(""); setActive(g.id); client.invalidateQueries({ queryKey: ["groups"] }); } });
  const list = groups.data ?? [];
  const current = list.find((g) => g.id === active) ?? list[0];
  return (
    <div className="page-content wide groups-page">
      <PageHead eyebrow="STUDY TOGETHER" title={t("groups.heading")} desc="Share readings, briefs and verified sources with your cohort." right={<button className="ghost" onClick={() => { create.reset(); setCreating(true); }}><Plus size={16} /> Create Study Group</button>} />
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); const clean = code.trim(); if (clean) join.mutate(clean); }}>
        <input aria-label="Invite code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Join with an invite code (try ONUS-L3X9)" />
        <button className="ghost" disabled={!code.trim() || join.isPending}>Join</button>
      </form>
      {join.isError && <p role="alert" className="form-error">{join.error.message}</p>}
      {groups.isLoading && <p className="micro">Loading groups…</p>}
      {groups.isError && <p role="alert" className="form-error">{groups.error.message}</p>}
      <div className="groups-layout">
        <nav className="group-list" aria-label="Your groups">
          {list.map((g) => <button key={g.id} className={g.id === current?.id ? "selected" : ""} onClick={() => setActive(g.id)}>{g.name}<span className="micro">{g.members.length} members</span></button>)}
        </nav>
        {current ? <GroupWorkspace key={current.id} group={current} /> : !groups.isLoading && <div className="empty-state"><h2>No study groups yet</h2><p>Create one or join with an invite code.</p></div>}
      </div>
      {creating && (
        <Modal title="Create a study group" onClose={() => setCreating(false)}>
          <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); create.mutate({ n: String(f.get("name")), u: String(f.get("unit")) }); }}>
            <label>Group name<input name="name" required placeholder="e.g. KU Constitutional Law Circle" /></label>
            <label>Unit
              <select name="unit" aria-label="Unit" required disabled={pickers.units.length === 0}>
                {pickers.units.length === 0 && <option value="">{pickers.loading ? "Loading units…" : "No units available"}</option>}
                {pickers.units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
              </select>
            </label>
            {create.isError && <p role="alert" className="form-error">{create.error.message}</p>}
            <button className="ink-button" disabled={create.isPending || pickers.units.length === 0}>{create.isPending ? "Creating…" : "Create group"}</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
