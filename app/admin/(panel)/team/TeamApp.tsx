"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { PiCopy, PiKey, PiLockSimple, PiMagnifyingGlass, PiPencilSimple, PiPlus, PiShieldCheck, PiTrash, PiUsersFour } from "react-icons/pi";
import { Avatar } from "@/components/admin/Avatars";
import { confirmDialog } from "@/components/admin/Dialogs";
import Select from "@/components/admin/Select";
import PasswordField from "@/components/admin/PasswordField";
import Sheet from "@/components/admin/Sheet";
import { addStaff, changeStaffRole, deleteGroup, removeStaff, saveGroup, setStaffActive, setStaffGroup, setStaffPassword, syncTeamLogins } from "@/app/admin/team-actions";
import { passwordProblem } from "@/lib/auth/passwords";
import { LEVELS, PERMISSIONS, ROLES, levelFor, levelPermission, permissionLabel, roleLabel, type Level, type LeveledModule, type Permission, type StaffRole } from "@/lib/auth/roles";

export interface TeamMember {
  email: string;
  name: string | null;
  role: StaffRole;
  active: boolean;
  /** A founding owner from ADMIN_EMAILS: always a super admin, locked here, but their password can be set. */
  owner: boolean;
  groupId?: string | null;
  avatarUrl?: string | null;
}

export interface StaffGroup {
  id: string;
  name: string;
  description: string;
  permissions: Permission[];
  members: number;
}

type Result = { ok: true; newLogin?: boolean } | { ok: false; error: string };
const field = "min-h-11 w-full min-w-0 border border-white/15 bg-[#100b28] px-3 text-base outline-none focus:border-[#4f9d8f] sm:text-sm";
const LABEL = "text-sm font-medium text-white/85";
const PRIMARY = "press inline-flex min-h-11 items-center justify-center gap-2 border border-[#4f9d8f] bg-[#2e7d6f] px-4 text-sm font-semibold disabled:opacity-40";
const SECONDARY = "press inline-flex min-h-11 items-center justify-center gap-2 border border-white/20 px-4 text-sm disabled:opacity-40";
const DANGER = "press inline-flex min-h-11 items-center justify-center gap-2 border border-[#f0a08a]/50 px-4 text-sm text-[#f0a08a] disabled:opacity-40";
const GROUP_PERMISSIONS = PERMISSIONS.filter((permission) => permission.id !== "users");
const SYNCED_KEY = "kaara.teamLoginsSynced";

export default function TeamApp({ members, me, pending = [], groups, syncLogins = false }: { members: TeamMember[]; me: string; pending?: string[]; groups: StaffGroup[]; syncLogins?: boolean }) {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ email: "", name: "", role: "sales" as StaffRole, groupId: "", password: "" });
  const [created, setCreated] = useState<{ email: string; password: string; newLogin: boolean } | null>(null);
  const [managing, setManaging] = useState<string | null>(null);
  const [password, setPassword] = useState<{ email: string; name: string; value: string } | null>(null);
  const [editing, setEditing] = useState<Omit<StaffGroup, "members" | "id"> & { id?: string } | null>(null);
  const [filter, setFilter] = useState("");
  const [busy, start] = useTransition();

  // Logins follow the team's roles; a super admin's visit brings them in line once per session (see syncTeamLogins).
  useEffect(() => {
    if (!syncLogins) return;
    try {
      if (window.sessionStorage.getItem(SYNCED_KEY)) return;
      window.sessionStorage.setItem(SYNCED_KEY, "1");
    } catch {
      // Without storage it simply runs on each visit.
    }
    void syncTeamLogins();
  }, [syncLogins]);

  function run(work: () => Promise<Result>, done?: (newLogin?: boolean) => void, success?: string) {
    start(async () => {
      const result = await work();
      if (!result.ok) toast.error(result.error);
      else { if (success) toast.success(success); done?.(result.newLogin); }
    });
  }

  const roleOptions = ROLES.map((role) => ({ value: role.id, label: role.label, hint: role.summary }));
  const groupOptions = [{ value: "", label: "No group", hint: "Their role decides their access" }, ...groups.map((group) => ({ value: group.id, label: group.name, hint: `${group.permissions.length} modules` }))];
  const groupOf = (member: TeamMember) => groups.find((item) => item.id === member.groupId);
  const query = filter.trim().toLowerCase();
  const shown = query ? members.filter((member) => `${member.name ?? ""} ${member.email} ${roleLabel(member.role)} ${groupOf(member)?.name ?? ""}`.toLowerCase().includes(query)) : members;
  const current = members.find((member) => member.email === managing) ?? null;
  const activeCount = members.filter((member) => member.active).length;

  function openAdd(email = "", role: StaffRole = "sales") {
    setForm({ email, name: "", role, groupId: "", password: "" });
    setAdding(true);
  }

  return (
    <div className="max-w-5xl pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-serif text-3xl">Team</h1>
          <p className="mt-1 max-w-2xl text-sm text-white/65">Who can sign in and what each person can use. Roles cover the usual cases; groups pick modules exactly.</p>
        </div>
        <button type="button" onClick={() => openAdd()} className={PRIMARY}><PiPlus size={15} aria-hidden="true" /> Add someone</button>
      </div>

      {created && (
        <div role="status" className="mt-5 border border-[#4f9d8f]/50 bg-[#2e7d6f]/15 p-4 text-sm">
          <p>{created.email} can now sign in with the password you set{created.newLogin ? "" : ", which replaced their old one"}.</p>
          <p className="mt-1 text-white/70">Share it privately. It is shown here only until you leave this page.</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 break-all bg-[#100b28] px-3 py-2 text-sm">{created.password}</code>
            <button type="button" aria-label="Copy password" onClick={() => { void navigator.clipboard.writeText(created.password).then(() => toast.success("Copied"), () => toast.error("Copy is blocked here")); }} className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/20"><PiCopy size={16} /></button>
            <button type="button" onClick={() => setCreated(null)} className="min-h-11 shrink-0 px-3 text-sm text-white/70 hover:text-white">Done</button>
          </div>
        </div>
      )}

      <section aria-labelledby="people-heading" className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="people-heading" className="text-lg">People <span className="text-sm font-normal text-white/65 tabular-nums">{activeCount} active{members.length > activeCount ? ` · ${members.length - activeCount} turned off` : ""}</span></h2>
          {members.length > 6 && (
            <label className="relative w-full sm:w-64">
              <span className="sr-only">Find someone</span>
              <PiMagnifyingGlass size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/60" />
              <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Find by name, email or role" className={`${field} pl-9`} />
            </label>
          )}
        </div>
        <ul className="mt-3 divide-y divide-white/10 border border-white/10 bg-[#171232]">
          {shown.map((member) => {
            const group = groupOf(member);
            const isMe = member.email === me;
            return (
              <li key={member.email} className={`grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 p-4 sm:grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_auto] ${member.active ? "" : "opacity-70"}`}>
                <Avatar person={{ email: member.email, name: member.name || member.email, avatarUrl: member.avatarUrl }} size={38} ring={false} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{member.name || member.email}{isMe && <span className="font-normal text-white/65"> (you)</span>}</p>
                  {member.name && <p className="truncate text-xs text-white/65">{member.email}</p>}
                </div>
                <div className="col-span-2 min-w-0 pl-[50px] sm:col-span-1 sm:pl-0">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm">
                    {member.owner && <PiShieldCheck size={15} aria-hidden="true" className="text-[#7fd0c1]" />}
                    <span>{group ? group.name : roleLabel(member.role)}</span>
                    {member.owner && <span className="text-xs text-white/65">· founding owner</span>}
                    {group && <span className="text-xs text-white/65">· group (role: {roleLabel(member.role)})</span>}
                  </p>
                  {!member.active && <p className="text-xs text-[#f0a08a]">Turned off</p>}
                </div>
                <div className="col-span-2 flex justify-end gap-2 sm:col-span-1">
                  {isMe ? (
                    <Link href="/admin/account" className={SECONDARY}>Your account</Link>
                  ) : member.owner ? (
                    <button type="button" disabled={busy} onClick={() => setPassword({ email: member.email, name: member.name || member.email, value: "" })} className={SECONDARY}><PiKey size={15} aria-hidden="true" /> Set password</button>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => setManaging(member.email)} className={SECONDARY} aria-label={`Manage ${member.name || member.email}`}><PiPencilSimple size={15} aria-hidden="true" /> Manage</button>
                  )}
                </div>
              </li>
            );
          })}
          {shown.length === 0 && <li className="p-6 text-center text-sm text-white/65">Nobody matches “{filter}”.</li>}
        </ul>
        {members.some((member) => member.owner) && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-white/65"><PiLockSimple size={13} aria-hidden="true" /> Founding owners are set in the hosting settings and are always super admins. Their password can be set here.</p>
        )}
      </section>

      {pending.length > 0 && (
        <section aria-labelledby="pending-heading" className="mt-8 border border-[#d8c07a]/40 bg-[#171232] p-4">
          <h2 id="pending-heading" className="text-base">Invited to shared items, waiting for a login</h2>
          <p className="mt-1 text-sm text-white/65">Someone shared an item with these people. Add them as a Guest with a password and they can open only what was shared.</p>
          <ul className="mt-2 divide-y divide-white/10">
            {pending.map((email) => (
              <li key={email} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm">{email}</span>
                <button type="button" disabled={busy} onClick={() => openAdd(email, "guest")} className={SECONDARY}>Add as guest</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10" aria-labelledby="groups-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="groups-heading" className="text-lg">Groups</h2>
            <p className="mt-1 max-w-2xl text-sm text-white/65">A group is a custom set of modules, for example “Scouts” with only To-dos, Shared and the Library. People in a group get exactly its modules instead of their role’s.</p>
          </div>
          <button type="button" onClick={() => setEditing({ name: "", description: "", permissions: [] })} className={SECONDARY}><PiPlus size={15} aria-hidden="true" /> New group</button>
        </div>
        {groups.length === 0 ? (
          <p className="mt-4 border border-dashed border-white/15 px-6 py-8 text-center text-sm text-white/65">No custom groups yet.</p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {groups.map((group) => (
              <li key={group.id} className="border border-white/10 bg-[#171232] p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-medium"><PiUsersFour size={16} aria-hidden="true" className="text-[#b9a8ff]" />{group.name}</p>
                    {group.description && <p className="mt-1 text-sm text-white/65">{group.description}</p>}
                  </div>
                  <span className="shrink-0 text-xs text-white/65 tabular-nums">{group.members} {group.members === 1 ? "person" : "people"}</span>
                </div>
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {group.permissions.length ? group.permissions.map((id) => <li key={id} className="border border-white/15 px-2 py-0.5 text-xs text-white/80">{permissionLabel(id)}</li>) : <li className="text-xs text-white/65">To-dos and Shared only</li>}
                </ul>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => setEditing({ id: group.id, name: group.name, description: group.description, permissions: group.permissions })} className="inline-flex min-h-10 items-center gap-1.5 px-2 text-sm text-[#7fd0c1]"><PiPencilSimple size={14} aria-hidden="true" /> Edit</button>
                  <button type="button" onClick={async () => { if (await confirmDialog({ title: `Delete “${group.name}”?`, body: group.members ? `${group.members} ${group.members === 1 ? "person goes" : "people go"} back to their role.` : "Nobody is in it.", confirmLabel: "Delete", danger: true })) run(() => deleteGroup(group.id), undefined, "Group deleted"); }} className="inline-flex min-h-10 items-center gap-1.5 px-2 text-sm text-[#f0a08a]"><PiTrash size={14} aria-hidden="true" /> Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10" aria-labelledby="roles-heading">
        <h2 id="roles-heading" className="text-lg">What each role can use</h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {ROLES.map((role) => (
            <div key={role.id} className="border border-white/10 bg-[#171232] p-4">
              <dt className="flex items-center gap-2 text-sm font-medium"><PiShieldCheck size={15} aria-hidden="true" className="text-white/60" />{role.label}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-white/70">{role.summary}</dd>
            </div>
          ))}
        </dl>
      </section>

      {adding && (
        <Sheet
          open
          onOpenChange={(open) => { if (!open) setAdding(false); }}
          title="Add someone"
          description="They sign in with their email and the password you set here. Share it with them privately."
          footer={
            <button
              type="submit"
              form="add-staff"
              disabled={busy || !form.email.trim() || Boolean(passwordProblem(form.password))}
              className={`${PRIMARY} w-full`}
            >
              {busy ? "Adding…" : "Add to the team"}
            </button>
          }
        >
          <form
            id="add-staff"
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const email = form.email.trim().toLowerCase();
              const problem = passwordProblem(form.password);
              if (problem) { toast.error(problem); return; }
              const { password: chosen, groupId } = form;
              run(
                async () => {
                  const added = await addStaff(form.email, form.name, form.role, chosen);
                  if (added.ok && groupId) {
                    const grouped = await setStaffGroup(email, groupId);
                    if (!grouped.ok) return grouped;
                  }
                  return added;
                },
                (newLogin) => {
                  setCreated({ email, password: chosen, newLogin: newLogin !== false });
                  setAdding(false);
                },
                "Added to the team"
              );
            }}
          >
            <label className={LABEL}>Email<input required type="email" autoComplete="off" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className={`${field} mt-1.5`} /></label>
            <label className={LABEL}>Name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Optional" className={`${field} mt-1.5`} /></label>
            <div className={LABEL}>Role<div className="mt-1.5"><Select value={form.role} onChange={(role) => setForm({ ...form, role: role as StaffRole })} options={roleOptions} label="Role" /></div></div>
            {groups.length > 0 && <div className={LABEL}>Group<div className="mt-1.5"><Select value={form.groupId} onChange={(groupId) => setForm({ ...form, groupId })} options={groupOptions} label="Group" /></div></div>}
            <PasswordField value={form.password} onChange={(value) => setForm({ ...form, password: value })} />
          </form>
        </Sheet>
      )}

      {current && (
        <Sheet
          open
          onOpenChange={(open) => { if (!open) setManaging(null); }}
          title={current.name || current.email}
          description={current.name ? current.email : undefined}
        >
          <div className="grid gap-5">
            <div className={LABEL}>
              Role
              <div className="mt-1.5"><Select value={current.role} disabled={busy} onChange={(role) => run(() => changeStaffRole(current.email, role as StaffRole), undefined, "Role changed")} options={roleOptions} label={`Role for ${current.email}`} /></div>
            </div>
            <div className={LABEL}>
              Group
              <div className="mt-1.5"><Select value={current.groupId ?? ""} disabled={busy} onChange={(groupId) => run(() => setStaffGroup(current.email, groupId || null), undefined, groupId ? "Added to the group" : "Back on their role")} options={groupOptions} label={`Group for ${current.email}`} /></div>
              {groupOf(current) && <p className="mt-1.5 text-xs font-normal text-[#c9bdff]">The “{groupOf(current)!.name}” group decides their access: {groupOf(current)!.permissions.map(permissionLabel).join(", ") || "To-dos and Shared only"}.</p>}
            </div>
            <div className="border-t border-white/10 pt-4">
              <p className={LABEL}>Password</p>
              <p className="mt-1 text-xs text-white/65">Set a new one and they are signed out everywhere.</p>
              <button type="button" disabled={busy} onClick={() => { setManaging(null); setPassword({ email: current.email, name: current.name || current.email, value: "" }); }} className={`${SECONDARY} mt-2`}><PiKey size={15} aria-hidden="true" /> Set password</button>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-white/10 pt-4">
              <button type="button" disabled={busy} onClick={() => run(() => setStaffActive(current.email, !current.active), undefined, current.active ? "Turned off" : "Turned back on")} className={SECONDARY}>
                {current.active ? "Turn off access" : "Turn access back on"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (await confirmDialog({ title: "Remove from the team?", body: `${current.email} will lose access straight away.`, confirmLabel: "Remove", danger: true })) {
                    run(() => removeStaff(current.email), () => setManaging(null), "Removed");
                  }
                }}
                className={DANGER}
              >
                <PiTrash size={15} aria-hidden="true" /> Remove
              </button>
            </div>
          </div>
        </Sheet>
      )}

      {password && (
        <Sheet
          open
          onOpenChange={(open) => { if (!open) setPassword(null); }}
          title="Set a new password"
          description={`For ${password.name}. They are signed out everywhere and use this password from now on.`}
          footer={<button type="button" disabled={busy || Boolean(passwordProblem(password.value))} onClick={() => { const { email, value } = password; run(() => setStaffPassword(email, value), (newLogin) => { setPassword(null); setCreated({ email, password: value, newLogin: Boolean(newLogin) }); }, "Password set"); }} className={`${PRIMARY} w-full`}>{busy ? "Saving…" : "Save password"}</button>}
        >
          <PasswordField value={password.value} onChange={(value) => setPassword({ ...password, value })} label="New password" autoFocus />
        </Sheet>
      )}

      {editing && (
        <Sheet
          open
          onOpenChange={(open) => { if (!open) setEditing(null); }}
          title={editing.id ? "Edit group" : "New group"}
          description="Tick the modules people in this group can open, and choose a level for Search and Google Ads. To-dos, Shared and their Account are always available. Forms come with Leads."
          footer={<button type="button" disabled={busy || !editing.name.trim()} onClick={() => run(() => saveGroup(editing), () => setEditing(null), editing.id ? "Group saved" : "Group created")} className={`${PRIMARY} w-full`}>{busy ? "Saving…" : "Save group"}</button>}
        >
          <div className="grid gap-4">
            <label className={LABEL}>Name<input value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} placeholder="e.g. Scouts" className={`${field} mt-1.5`} /></label>
            <label className={LABEL}>What it is for<input value={editing.description} onChange={(event) => setEditing({ ...editing, description: event.target.value })} placeholder="Optional" className={`${field} mt-1.5`} /></label>
            <fieldset>
              <legend className={`${LABEL} mb-2`}>Modules</legend>
              <ul className="grid gap-1.5">
                {GROUP_PERMISSIONS.map((permission) => {
                  if (permission.levels) {
                    const leveled = permission.id as LeveledModule;
                    const level = levelFor(editing.permissions, leveled);
                    const setLevel = (next: string) => {
                      const rest = editing.permissions.filter((id) => id.split(":")[0] !== leveled);
                      setEditing({ ...editing, permissions: next ? [...rest, levelPermission(leveled, next as Level)] : rest });
                    };
                    return (
                      <li key={permission.id} className={`flex min-h-14 flex-wrap items-center justify-between gap-3 border px-3 py-2 transition-colors ${level ? "border-[#4f9d8f] bg-[#2e7d6f]/15" : "border-white/15"}`}>
                        <span className="min-w-0 flex-1"><span className="block text-sm">{permission.label}</span><span className="block text-xs text-white/65">{level ? permission.levels[level] : permission.summary}</span></span>
                        <div className="w-32"><Select size="sm" value={level ?? ""} onChange={setLevel} label={`${permission.label} access`} options={[{ value: "", label: "No access" }, ...LEVELS.map((item) => ({ value: item.id, label: item.label, hint: permission.levels?.[item.id] }))]} /></div>
                      </li>
                    );
                  }
                  const on = editing.permissions.includes(permission.id);
                  return (
                    <li key={permission.id}>
                      <label className={`flex min-h-14 cursor-pointer items-center gap-3 border px-3 transition-colors ${on ? "border-[#4f9d8f] bg-[#2e7d6f]/15" : "border-white/15"}`}>
                        <input type="checkbox" checked={on} onChange={() => setEditing({ ...editing, permissions: on ? editing.permissions.filter((id) => id !== permission.id) : [...editing.permissions, permission.id] })} className="h-4 w-4 accent-[#4f9d8f]" />
                        <span><span className="block text-sm">{permission.label}</span><span className="block text-xs text-white/65">{permission.summary}</span></span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          </div>
        </Sheet>
      )}
    </div>
  );
}
