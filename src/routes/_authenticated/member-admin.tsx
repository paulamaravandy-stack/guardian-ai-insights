import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { Users, UsersRound, Link2, ArrowRightLeft, Repeat, UserPlus, History, Lock, X, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppShell, PageHeader, StatCard } from "@/components/app-shell";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { formatDate, formatDateTime } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/member-admin")({
  head: () => ({
    meta: [
      { title: "Member Administration — OsusuGuard AI" },
      { name: "description", content: "Add, transfer and swap members between Osusu savings groups." },
    ],
  }),
  component: MemberAdminPage,
});

const CONFIRM_TEXT =
  "Please confirm this membership change. The selected members' historical contribution and transaction records will be preserved.";
const PAGE_SIZE = 10;
type Modal = null | "add" | "transfer" | "swap" | "history";

function MemberAdminPage() {
  const { data: isAdmin, isLoading } = useIsAdmin();
  if (isLoading) return <AppShell><PageHeader title="Member Administration" subtitle="Checking permissions…" /></AppShell>;
  if (!isAdmin)
    return (
      <AppShell>
        <PageHeader title="Member Administration" subtitle="Restricted area" />
        <div className="glass rounded-2xl p-8 text-center" role="alert">
          <Lock className="mx-auto h-8 w-8 text-gold" />
          <p className="mt-3 font-semibold">Access denied</p>
          <p className="mt-1 text-sm text-muted-foreground">Only administrators can manage group memberships.</p>
        </div>
      </AppShell>
    );
  return <Content />;
}

function useData() {
  const members = useQuery({
    queryKey: ["ma-members"],
    queryFn: async () => (await supabase.from("members").select("id, full_name, member_number, phone, status, joined_at").order("full_name")).data ?? [],
  });
  const groups = useQuery({
    queryKey: ["ma-groups"],
    queryFn: async () => (await supabase.from("groups").select("id, name").order("name")).data ?? [],
  });
  const memberships = useQuery({
    queryKey: ["ma-memberships"],
    queryFn: async () => (await supabase.from("group_members").select("id, group_id, member_id, status, joined_at, left_at")).data ?? [],
  });
  const history = useQuery({
    queryKey: ["ma-history"],
    queryFn: async () =>
      (await supabase.from("audit_logs").select("*").in("action", ["MEMBER_ADDED", "MEMBER_TRANSFERRED", "MEMBERS_SWAPPED"]).order("created_at", { ascending: false }).limit(200)).data ?? [],
  });
  return { members: members.data ?? [], groups: groups.data ?? [], memberships: memberships.data ?? [], history: history.data ?? [] };
}

function Content() {
  const qc = useQueryClient();
  const { members, groups, memberships, history } = useData();
  const [modal, setModal] = useState<Modal>(null);
  const [q, setQ] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sort, setSort] = useState<"name" | "number" | "joined">("name");
  const [page, setPage] = useState(0);

  const groupName = (id: string) => groups.find((g) => g.id === id)?.name ?? "—";
  const active = memberships.filter((m) => m.status === "active");
  const activeGroupsOf = (memberId: string) => active.filter((m) => m.member_id === memberId);
  const refresh = () => ["ma-members", "ma-memberships", "ma-history", "members", "group_members"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    let r = members.filter((m) =>
      (!term || m.full_name.toLowerCase().includes(term) || (m.member_number ?? "").toLowerCase().includes(term) || (m.phone ?? "").includes(term)) &&
      (!statusFilter || m.status === statusFilter) &&
      (!groupFilter || active.some((a) => a.member_id === m.id && a.group_id === groupFilter)),
    );
    r = [...r].sort((a, b) =>
      sort === "number" ? (a.member_number ?? "").localeCompare(b.member_number ?? "") : sort === "joined" ? b.joined_at.localeCompare(a.joined_at) : a.full_name.localeCompare(b.full_name),
    );
    return r;
  }, [members, q, statusFilter, groupFilter, sort, active]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const shown = rows.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const moves = history.filter((h) => h.action !== "MEMBER_ADDED" && Date.now() - new Date(h.created_at).getTime() < 30 * 864e5).length;

  return (
    <AppShell>
      <PageHeader
        title="Member Administration"
        subtitle="Add, transfer and swap members across savings groups"
        action={
          <div className="flex flex-wrap gap-2">
            <Btn onClick={() => setModal("add")} icon={<UserPlus className="h-4 w-4" />}>Add Member</Btn>
            <Btn onClick={() => setModal("transfer")} icon={<ArrowRightLeft className="h-4 w-4" />}>Transfer Member</Btn>
            <Btn onClick={() => setModal("swap")} icon={<Repeat className="h-4 w-4" />}>Swap Members</Btn>
            <Btn variant="ghost" onClick={() => setModal("history")} icon={<History className="h-4 w-4" />}>View Membership History</Btn>
          </div>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Registered Members" value={String(members.length)} icon={Users} />
        <StatCard label="Active Memberships" value={String(active.length)} icon={Link2} tone="chart-3" />
        <StatCard label="Savings Groups" value={String(groups.length)} icon={UsersRound} tone="gold" />
        <StatCard label="Transfers & Swaps (30 days)" value={String(moves)} icon={ArrowRightLeft} />
      </div>

      <div className="glass mt-6 rounded-2xl p-6">
        <div className="mb-4 flex flex-wrap gap-3">
          <label className="relative flex-1 min-w-[200px]">
            <span className="sr-only">Search members</span>
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search name, member number or phone" className={`${inputCls} pl-9`} />
          </label>
          <select aria-label="Filter by group" value={groupFilter} onChange={(e) => { setGroupFilter(e.target.value); setPage(0); }} className={inputCls + " w-auto"}>
            <option value="">All groups</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <select aria-label="Filter by status" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }} className={inputCls + " w-auto"}>
            <option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option>
          </select>
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className={inputCls + " w-auto"}>
            <option value="name">Sort: Name</option><option value="number">Sort: Member number</option><option value="joined">Sort: Newest</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-4">Member</th><th className="pr-4">Number</th><th className="pr-4">Current group(s)</th><th className="pr-4">Status</th><th className="pr-4">Joined</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => {
                const gs = activeGroupsOf(m.id);
                return (
                  <tr key={m.id} className="border-t border-border/50">
                    <td className="py-3 pr-4 font-medium">{m.full_name}</td>
                    <td className="pr-4 font-mono text-xs">{m.member_number ?? "—"}</td>
                    <td className="pr-4">{gs.length ? gs.map((g) => groupName(g.group_id)).join(", ") : <span className="text-muted-foreground">No group</span>}</td>
                    <td className="pr-4 capitalize">{m.status}</td>
                    <td className="pr-4">{formatDate(m.joined_at)}</td>
                    <td className="space-x-2 whitespace-nowrap">
                      <button className="text-xs text-primary hover:underline" onClick={() => setModal("add")}>Add to group</button>
                      {gs.length > 0 && <button className="text-xs text-primary hover:underline" onClick={() => setModal("transfer")}>Transfer</button>}
                    </td>
                  </tr>
                );
              })}
              {shown.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-muted-foreground">No members match your search.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
          <span>{rows.length} member(s)</span>
          <div className="flex items-center gap-2">
            <button disabled={page === 0} onClick={() => setPage(page - 1)} className="rounded-lg px-3 py-1 hover:bg-accent disabled:opacity-40">Previous</button>
            <span>Page {page + 1} of {pages}</span>
            <button disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="rounded-lg px-3 py-1 hover:bg-accent disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>

      {modal === "add" && <AddModal groups={groups} members={members} activeGroupsOf={activeGroupsOf} onClose={() => setModal(null)} onDone={refresh} />}
      {modal === "transfer" && <TransferModal groups={groups} members={members} activeGroupsOf={activeGroupsOf} groupName={groupName} onClose={() => setModal(null)} onDone={refresh} />}
      {modal === "swap" && <SwapModal groups={groups} members={members} active={active} groupName={groupName} onClose={() => setModal(null)} onDone={refresh} />}
      {modal === "history" && <HistoryModal history={history} members={members} groupName={groupName} onClose={() => setModal(null)} />}
    </AppShell>
  );
}

type M = { id: string; full_name: string; member_number: string | null };
type G = { id: string; name: string };
type GM = { group_id: string; member_id: string };
const inputCls = "w-full rounded-xl border border-border bg-secondary/40 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary";

function Btn({ children, onClick, icon, variant, disabled, type }: { children: ReactNode; onClick?: () => void; icon?: ReactNode; variant?: "ghost"; disabled?: boolean; type?: "submit" | "button" }) {
  return (
    <button type={type ?? "button"} disabled={disabled} onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${variant === "ghost" ? "border border-border hover:bg-accent" : "bg-primary text-primary-foreground hover:opacity-90"}`}>
      {icon}{children}
    </button>
  );
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="glass max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">{title}</h2>
          <button aria-label="Close" onClick={onClose} className="rounded-lg p-1 hover:bg-accent"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="mb-3 block text-sm"><span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>{children}</label>;
}

function MemberPicker({ members, value, onChange, label, filter }: { members: M[]; value: string; onChange: (v: string) => void; label: string; filter?: (m: M) => boolean }) {
  const [q, setQ] = useState("");
  const list = members.filter((m) => (!filter || filter(m)) && (!q || m.full_name.toLowerCase().includes(q.toLowerCase()) || (m.member_number ?? "").toLowerCase().includes(q.toLowerCase())));
  return (
    <Field label={label}>
      <input aria-label={`Search ${label}`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or member number" className={inputCls + " mb-2"} />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>
        <option value="">Select member…</option>
        {list.map((m) => <option key={m.id} value={m.id}>{m.full_name} {m.member_number ? `(${m.member_number})` : ""}</option>)}
      </select>
    </Field>
  );
}

function errMsg(e: { message: string; code?: string }) {
  if (e.code === "42501" || /forbidden|permission/i.test(e.message)) return "Permission denied: administrators only.";
  return e.message;
}

function ConfirmBox({ summary, onBack, onConfirm, busy }: { summary: ReactNode; onBack: () => void; onConfirm: () => void; busy: boolean }) {
  return (
    <div>
      <div className="rounded-xl bg-secondary/40 p-4 text-sm">{summary}</div>
      <p className="mt-4 rounded-xl border border-gold/40 bg-gold/10 p-3 text-sm">{CONFIRM_TEXT}</p>
      <div className="mt-4 flex justify-end gap-2">
        <Btn variant="ghost" onClick={onBack} disabled={busy}>Back</Btn>
        <Btn onClick={onConfirm} disabled={busy}>{busy ? "Processing…" : "Confirm"}</Btn>
      </div>
    </div>
  );
}

function AddModal({ groups, members, activeGroupsOf, onClose, onDone }: { groups: G[]; members: M[]; activeGroupsOf: (id: string) => GM[]; onClose: () => void; onDone: () => void }) {
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [groupId, setGroupId] = useState("");
  const [memberId, setMemberId] = useState("");
  const [f, setF] = useState({ full_name: "", member_number: "", phone: "", national_id: "" });
  const [reason, setReason] = useState("");
  const [step, setStep] = useState<"form" | "confirm">("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const gName = groups.find((g) => g.id === groupId)?.name;

  const validate = () => {
    if (!groupId && mode === "existing") return "Select a group.";
    if (mode === "existing") {
      if (!memberId) return "Select a member.";
      if (activeGroupsOf(memberId).some((g) => g.group_id === groupId)) return "This member is already in the selected group.";
    } else {
      if (f.full_name.trim().length < 2) return "Full name is required.";
      if (!f.member_number.trim()) return "Member number is required.";
      if (members.some((m) => (m.member_number ?? "").toUpperCase() === f.member_number.trim().toUpperCase())) return "That member number is already in use.";
      if (f.phone && !/^[+0-9 ()-]{6,20}$/.test(f.phone)) return "Enter a valid phone number.";
    }
    return "";
  };
  const submit = async () => {
    setBusy(true); setError("");
    const { error } = mode === "existing"
      ? await supabase.rpc("admin_add_member_to_group", { _member_id: memberId, _group_id: groupId, _reason: reason || undefined })
      : await supabase.rpc("admin_register_member", { _full_name: f.full_name, _member_number: f.member_number, _phone: f.phone, _national_id: f.national_id, _group_id: groupId || undefined, _reason: reason || undefined } as never);
    setBusy(false);
    if (error) { setError(errMsg(error)); setStep("form"); toast.error(errMsg(error)); return; }
    toast.success(mode === "existing" ? "Member added to group" : "New member registered");
    onDone(); onClose();
  };

  return (
    <Dialog title="Add Member to Group" onClose={onClose}>
      {step === "form" ? (
        <form onSubmit={(e) => { e.preventDefault(); const v = validate(); if (v) setError(v); else { setError(""); setStep("confirm"); } }}>
          <div className="mb-4 flex gap-2">
            <Btn variant={mode === "existing" ? undefined : "ghost"} onClick={() => setMode("existing")}>Existing member</Btn>
            <Btn variant={mode === "new" ? undefined : "ghost"} onClick={() => setMode("new")}>Register new member</Btn>
          </div>
          <Field label={mode === "new" ? "Group (optional)" : "Savings group"}>
            <select aria-label="Savings group" value={groupId} onChange={(e) => setGroupId(e.target.value)} className={inputCls}>
              <option value="">Select group…</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </Field>
          {mode === "existing" ? (
            <MemberPicker members={members} value={memberId} onChange={setMemberId} label="Member" />
          ) : (
            <>
              <Field label="Full name *"><input maxLength={100} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} className={inputCls} /></Field>
              <Field label="Member number *"><input maxLength={30} value={f.member_number} onChange={(e) => setF({ ...f, member_number: e.target.value })} className={inputCls} placeholder="e.g. OSU-0013" /></Field>
              <Field label="Phone"><input maxLength={20} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} className={inputCls} /></Field>
              <Field label="National ID"><input maxLength={40} value={f.national_id} onChange={(e) => setF({ ...f, national_id: e.target.value })} className={inputCls} /></Field>
            </>
          )}
          <Field label="Note (optional)"><input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} /></Field>
          {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end"><Btn type="submit">Review</Btn></div>
        </form>
      ) : (
        <ConfirmBox busy={busy} onBack={() => setStep("form")} onConfirm={submit}
          summary={<p>{mode === "existing" ? <><b>{members.find((m) => m.id === memberId)?.full_name}</b> will be added to <b>{gName}</b>.</> : <>New member <b>{f.full_name}</b> ({f.member_number}) will be registered{gName ? <> and added to <b>{gName}</b></> : null}.</>}</p>} />
      )}
    </Dialog>
  );
}

function TransferModal({ groups, members, activeGroupsOf, groupName, onClose, onDone }: { groups: G[]; members: M[]; activeGroupsOf: (id: string) => GM[]; groupName: (id: string) => string; onClose: () => void; onDone: () => void }) {
  const [memberId, setMemberId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [step, setStep] = useState<"form" | "confirm">("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = memberId ? activeGroupsOf(memberId) : [];
  const m = members.find((x) => x.id === memberId);

  const validate = () => {
    if (!memberId) return "Select a member.";
    if (!from) return "Select the source group.";
    if (!to) return "Select the destination group.";
    if (from === to) return "Source and destination groups must be different.";
    if (current.some((g) => g.group_id === to)) return "Member is already active in the destination group.";
    return "";
  };
  const submit = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("admin_transfer_member", { _member_id: memberId, _from_group: from, _to_group: to, _reason: reason || undefined });
    setBusy(false);
    if (error) { setError(errMsg(error)); setStep("form"); toast.error(errMsg(error)); return; }
    toast.success("Member transferred"); onDone(); onClose();
  };
  return (
    <Dialog title="Transfer Member" onClose={onClose}>
      {step === "form" ? (
        <form onSubmit={(e) => { e.preventDefault(); const v = validate(); if (v) setError(v); else { setError(""); setStep("confirm"); } }}>
          <MemberPicker members={members} value={memberId} onChange={(v) => { setMemberId(v); setFrom(""); }} label="Member" filter={(x) => activeGroupsOf(x.id).length > 0} />
          {memberId && <p className="mb-3 text-xs text-muted-foreground">Current group(s): {current.map((g) => groupName(g.group_id)).join(", ") || "none"}</p>}
          <Field label="From group">
            <select aria-label="From group" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls}>
              <option value="">Select source…</option>{current.map((g) => <option key={g.group_id} value={g.group_id}>{groupName(g.group_id)}</option>)}
            </select>
          </Field>
          <Field label="To group">
            <select aria-label="To group" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls}>
              <option value="">Select destination…</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </Field>
          <Field label="Reason (optional)"><input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} /></Field>
          {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end"><Btn type="submit">Review transfer</Btn></div>
        </form>
      ) : (
        <ConfirmBox busy={busy} onBack={() => setStep("form")} onConfirm={submit}
          summary={<><p><b>{m?.full_name}</b> {m?.member_number && `(${m.member_number})`}</p><p className="mt-1">{groupName(from)} → <b>{groupName(to)}</b></p>{reason && <p className="mt-1 text-muted-foreground">Reason: {reason}</p>}</>} />
      )}
    </Dialog>
  );
}

function SwapModal({ groups, members, active, groupName, onClose, onDone }: { groups: G[]; members: M[]; active: GM[]; groupName: (id: string) => string; onClose: () => void; onDone: () => void }) {
  const [ga, setGa] = useState(""); const [ma, setMa] = useState("");
  const [gb, setGb] = useState(""); const [mb, setMb] = useState("");
  const [reason, setReason] = useState("");
  const [step, setStep] = useState<"form" | "confirm">("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inGroup = (g: string) => (x: M) => active.some((a) => a.group_id === g && a.member_id === x.id);
  const name = (id: string) => members.find((x) => x.id === id)?.full_name ?? "—";
  const validate = () => {
    if (!ga || !ma || !gb || !mb) return "Select both groups and both members.";
    if (ma === mb) return "Cannot swap a member with themselves.";
    if (ga === gb) return "Choose two different groups.";
    if (active.some((a) => a.member_id === ma && a.group_id === gb)) return `${name(ma)} is already in ${groupName(gb)}.`;
    if (active.some((a) => a.member_id === mb && a.group_id === ga)) return `${name(mb)} is already in ${groupName(ga)}.`;
    return "";
  };
  const submit = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("admin_swap_members", { _member_a: ma, _group_a: ga, _member_b: mb, _group_b: gb, _reason: reason || undefined });
    setBusy(false);
    if (error) { setError(errMsg(error)); setStep("form"); toast.error(errMsg(error)); return; }
    toast.success("Members swapped"); onDone(); onClose();
  };
  const groupSel = (label: string, v: string, set: (s: string) => void) => (
    <Field label={label}><select aria-label={label} value={v} onChange={(e) => set(e.target.value)} className={inputCls}><option value="">Select group…</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
  );
  return (
    <Dialog title="Swap Members" onClose={onClose}>
      {step === "form" ? (
        <form onSubmit={(e) => { e.preventDefault(); const v = validate(); if (v) setError(v); else { setError(""); setStep("confirm"); } }}>
          {groupSel("First group", ga, (s) => { setGa(s); setMa(""); })}
          {ga && <MemberPicker members={members} value={ma} onChange={setMa} label="First member" filter={inGroup(ga)} />}
          {groupSel("Second group", gb, (s) => { setGb(s); setMb(""); })}
          {gb && <MemberPicker members={members} value={mb} onChange={setMb} label="Second member" filter={inGroup(gb)} />}
          <Field label="Reason (optional)"><input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} /></Field>
          {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end"><Btn type="submit">Review swap</Btn></div>
        </form>
      ) : (
        <ConfirmBox busy={busy} onBack={() => setStep("form")} onConfirm={submit}
          summary={<><p><b>{name(ma)}</b>: {groupName(ga)} → <b>{groupName(gb)}</b></p><p className="mt-1"><b>{name(mb)}</b>: {groupName(gb)} → <b>{groupName(ga)}</b></p>{reason && <p className="mt-1 text-muted-foreground">Reason: {reason}</p>}</>} />
      )}
    </Dialog>
  );
}

function HistoryModal({ history, members, groupName, onClose }: { history: { id: string; action: string; actor_name: string; created_at: string; details: string | null; operation_ref?: string | null }[]; members: M[]; groupName: (id: string) => string; onClose: () => void }) {
  const [filter, setFilter] = useState("");
  const name = (id?: string) => members.find((m) => m.id === id)?.full_name ?? "Unknown member";
  const describe = (action: string, raw: string | null) => {
    let d: Record<string, string> = {};
    try { d = JSON.parse(raw ?? "{}"); } catch { return raw ?? ""; }
    if (action === "MEMBER_ADDED") return `${name(d.member_id)} added${d.to_group_id ? ` to ${groupName(d.to_group_id)}` : ""}${d.new_member ? " (new registration)" : ""}`;
    if (action === "MEMBER_TRANSFERRED") return `${name(d.member_id)}: ${groupName(d.from_group_id)} → ${groupName(d.to_group_id)}`;
    return `${name(d.member_a)}: ${groupName(d.from_group_a)} → ${groupName(d.to_group_a)} · ${name(d.member_b)}: ${groupName(d.from_group_b)} → ${groupName(d.to_group_b)}`;
  };
  const list = history.filter((h) => !filter || h.action === filter);
  return (
    <Dialog title="Membership History" onClose={onClose}>
      <select aria-label="Filter history" value={filter} onChange={(e) => setFilter(e.target.value)} className={inputCls + " mb-4"}>
        <option value="">All actions</option><option value="MEMBER_ADDED">Added</option><option value="MEMBER_TRANSFERRED">Transfers</option><option value="MEMBERS_SWAPPED">Swaps</option>
      </select>
      <ul className="space-y-2">
        {list.map((h) => {
          let reason = "";
          try { reason = JSON.parse(h.details ?? "{}").reason ?? ""; } catch { /* plain text */ }
          return (
            <li key={h.id} className="rounded-xl bg-secondary/40 p-3 text-sm">
              <div className="flex justify-between text-xs text-muted-foreground"><span className="font-mono">{h.action} {h.operation_ref ? `· ${h.operation_ref}` : ""}</span><span>{formatDateTime(h.created_at)}</span></div>
              <p className="mt-1">{describe(h.action, h.details)}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">By {h.actor_name}{reason ? ` · Reason: ${reason}` : ""}</p>
            </li>
          );
        })}
        {list.length === 0 && <li className="py-8 text-center text-sm text-muted-foreground">No membership changes recorded yet.</li>}
      </ul>
    </Dialog>
  );
}
