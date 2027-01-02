"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { PiCopy, PiEnvelopeSimple, PiKey, PiLinkSimple, PiLockSimple, PiMagnifyingGlass, PiPencilSimple, PiPlus, PiShieldCheck, PiTrash, PiUserPlus, PiUsersFour, PiWhatsappLogo } from "react-icons/pi";
import { Avatar } from "@/components/admin/Avatars";
import { confirmDialog } from "@/components/admin/Dialogs";
import Select from "@/components/admin/Select";
import PasswordField from "@/components/admin/PasswordField";
import Sheet from "@/components/admin/Sheet";
import { addStaff, changeStaffRole, declineAccessRequest, deleteGroup, removeStaff, saveGroup, sendPasswordLink, setStaffActive, setStaffGroup, setStaffPassword, syncTeamLogins, type LinkShare } from "@/app/admin/team-actions";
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
  /** Their latest unused set-password link, if worth showing. */
  link?: { purpose: "invite" | "reset"; expiresAt: string; expired: boolean } | null;
}

export interface PendingRequest {
  id: string;
  email: string;
  name: string;
  message: string;
  createdAt: string;
}

export interface StaffGroup {
  id: string;
  name: string;
  description: string;
  permissions: Permission[];
  members: number;
}

type Result = { ok: true; newLogin?: boolean; link?: LinkShare } | { ok: false; error: string };
type Shared = { email: string; name: string | null; newLogin: boolean } & ({ kind: "password"; password: string } | { kind: "link"; link: LinkShare });

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const field = "min-h-11 w-full min-w-0 border border-white/15 bg-[#100b28] px-3 text-base outline-none focus:border-[#4f9d8f] sm:text-sm";
const LABEL = "text-sm font-medium text-white/85";
const PRIMARY = "press inline-flex min-h-11 items-center justify-center gap-2 border border-[#4f9d8f] bg-[#2e7d6f] px-4 text-sm font-semibold disabled:opacity-40";
const SECONDARY = "press inline-flex min-h-11 items-center justify-center gap-2 border border-white/20 px-4 text-sm disabled:opacity-40";
const DANGER = "press inline-flex min-h-11 items-center justify-center gap-2 border border-[#f0a08a]/50 px-4 text-sm text-[#f0a08a] disabled:opacity-40";
const GROUP_PERMISSIONS = PERMISSIONS.filter((permission) => permission.id !== "users");
const SYNCED_KEY = "kaara.teamLoginsSynced";

export default function TeamApp({ members, me, pending = [], requests = [], openRequest = null, groups, syncLogins = false }: { members: TeamMember[]; me: string; pending?: string[]; requests?: PendingRequest[]; openRequest?: string | null; groups: StaffGroup[]; syncLogins?: boolean }) {
  // A deep link from the To-do or notification (/admin/team?request=<id>) opens that request's Approve screen.
  const [arrival] = useState(() => (openRequest ? requests.find((item) => item.id === openRequest) ?? null : null));
  const [adding, setAdding] = useState(Boolean(arrival));
  const [form, setForm] = useState({ email: arrival?.email ?? "", name: arrival?.name ?? "", role: (arrival ? "guest" : "sales") as StaffRole, groupId: "", password: "", mode: "link" as "link" | "password", requestId: arrival?.id ?? null });
  const [created, setCreated] = useState<Shared | null>(null);
  const [declining, setDeclining] = useState<{ request: PendingRequest; tell: boolean } | null>(null);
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

  function run(work: () => Promise<Result>, done?: (newLogin?: boolean, link?: LinkShare) => void, success?: string) {
    start(async () => {
      const result = await work();
      if (!result.ok) toast.error(result.error);
      else { if (success) toast.success(success); done?.(result.newLogin, result.link); }
    });
  }

  function sendLink(member: { email: string; name: string | null }) {
    run(() => sendPasswordLink(member.email), (newLogin, link) => {
      setManaging(null);
      if (link) setCreated({ email: member.email, name: member.name, newLogin: Boolean(newLogin), kind: "link", link });
    }, "New link made");
  }

  const roleOptions = ROLES.map((role) => ({ value: role.id, label: role.label, hint: role.summary }));
  const groupOptions = [{ value: "", label: "No group", hint: "Their role decides their access" }, ...groups.map((group) => ({ value: group.id, label: group.name, hint: `${group.permissions.length} modules` }))];
  const groupOf = (member: TeamMember) => groups.find((item) => item.id === member.groupId);
  const query = filter.trim().toLowerCase();
  const shown = query ? members.filter((member) => `${member.name ?? ""} ${member.email} ${roleLabel(member.role)} ${groupOf(member)?.name ?? ""}`.toLowerCase().includes(query)) : members;
  const current = members.find((member) => member.email === managing) ?? null;
  const activeCount = members.filter((member) => member.active).length;

  function openAdd(email = "", role: StaffRole = "sales", name = "", requestId: string | null = null) {
    setForm({ email, name, role, groupId: "", password: "", mode: "link", requestId });
    setAdding(true);
  }

  const approving = form.requestId ? requests.find((item) => item.id === form.requestId) ?? null : null;

  return (
    <div className="max-w-5xl pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-serif text-3xl">Team</h1>
          <p className="mt-1 max-w-2xl text-sm text-white/65">Who can sign in and what each person can use. Roles cover the usual cases; groups pick modules exactly.</p>
        </div>
        <button type="button" onClick={() => openAdd()} className={PRIMARY}><PiPlus size={15} aria-hidden="true" /> Add someone</button>
      </div>

      {created && <SharePanel shared={created} onDone={() => setCreated(null)} />}

      {requests.length > 0 && (
        <section aria-labelledby="requests-heading" className="mt-6 border border-[#d8c07a]/40 bg-[#171232] p-4">
          <h2 id="requests-heading" className="text-base">Asking for access <span className="text-sm font-normal text-white/65 tabular-nums">{requests.length}</span></h2>
          <p className="mt-1 text-sm text-white/65">From the sign-in page. Approving lets you choose their role or group and emails them a link to set their password. Nothing is granted until you approve.</p>
          <ul className="mt-2 divide-y divide-white/10">
            {requests.map((request) => {
              const onTeam = members.some((member) => member.email === request.email);
              return (
                <li key={request.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{request.name} <span className="font-normal text-white/65">{request.email}</span></p>
                    {request.message && <p className="mt-0.5 line-clamp-3 text-sm text-white/75">“{request.message}”</p>}
                    <p className="mt-0.5 text-xs text-white/55">{when(request.createdAt)}{onTeam ? " · already on the team: Decline, then Send a new link if they need one" : ""}</p>
                  </div>
                  <div className="flex gap-2">
                    {!onTeam && <button type="button" disabled={busy} onClick={() => openAdd(request.email, "guest", request.name, request.id)} className={PRIMARY}><PiUserPlus size={15} aria-hidden="true" /> Approve</button>}
                    <button type="button" disabled={busy} onClick={() => setDeclining({ request, tell: false })} className={SECONDARY}>Decline</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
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
                  {member.link && (
                    <p className={`text-xs ${member.link.expired ? "text-[#f0a08a]" : "text-[#d8c07a]"}`}>
                      {member.link.expired ? "Invite expired" : `${member.link.purpose === "invite" ? "Invite sent" : "Reset link sent"} · expires ${when(member.link.expiresAt)}`}
                    </p>
                  )}
                </div>
                <div className="col-span-2 flex justify-end gap-2 sm:col-span-1">
                  {isMe ? (
                    <Link href="/admin/account" className={SECONDARY}>Your account</Link>
                  ) : member.owner ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => sendLink(member)} className={SECONDARY}><PiLinkSimple size={15} aria-hidden="true" /> Send a new link</button>
                      <button type="button" disabled={busy} onClick={() => setPassword({ email: member.email, name: member.name || member.email, value: "" })} className={SECONDARY}><PiKey size={15} aria-hidden="true" /> Set password</button>
                    </>
                  ) : member.link?.expired ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => sendLink(member)} className={SECONDARY}><PiLinkSimple size={15} aria-hidden="true" /> Send a new link</button>
                      <button type="button" disabled={busy} onClick={() => setManaging(member.email)} className={SECONDARY} aria-label={`Manage ${member.name || member.email}`}><PiPencilSimple size={15} aria-hidden="true" /> Manage</button>
                    </>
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
          <p className="mt-1 text-sm text-white/65">Someone shared an item with these people. Add them as a Guest and they can open only what was shared.</p>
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
          title={approving ? `Approve ${approving.name}` : "Add someone"}
          description={form.mode === "link" ? "We email them a link to set their own password. You can also copy the link or share it on WhatsApp." : "They sign in with their email and the password you set here. Share it with them privately."}
          footer={
            <button
              type="submit"
              form="add-staff"
              disabled={busy || !form.email.trim() || (form.mode === "password" && Boolean(passwordProblem(form.password)))}
              className={`${PRIMARY} w-full`}
            >
              {busy ? "Adding…" : approving ? "Approve and send the link" : form.mode === "link" ? "Add and send the link" : "Add to the team"}
            </button>
          }
        >
          <form
            id="add-staff"
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const email = form.email.trim().toLowerCase();
              const chosen = form.mode === "password" ? form.password : null;
              if (chosen !== null) {
                const problem = passwordProblem(chosen);
                if (problem) { toast.error(problem); return; }
              }
              const { name, groupId, requestId } = form;
              run(
                () => addStaff(form.email, name, form.role, chosen, { groupId: groupId || null, requestId }),
                (newLogin, link) => {
                  const base = { email, name: name.trim() || null, newLogin: newLogin !== false };
                  setCreated(link ? { ...base, kind: "link", link } : { ...base, kind: "password", password: chosen ?? "" });
                  setAdding(false);
                },
                approving ? "Approved and added" : "Added to the team"
              );
            }}
          >
            {approving?.message && <p className="border-l-2 border-[#d8c07a]/60 pl-3 text-sm text-white/75">“{approving.message}”</p>}
            <label className={LABEL}>Name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Optional" className={`${field} mt-1.5`} /></label>
            <label className={LABEL}>Email<input required type="email" autoComplete="off" readOnly={Boolean(approving)} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className={`${field} mt-1.5 ${approving ? "text-white/70" : ""}`} /></label>
            <div className={LABEL}>Role<div className="mt-1.5"><Select value={form.role} onChange={(role) => setForm({ ...form, role: role as StaffRole })} options={roleOptions} label="Role" /></div>{approving && form.role === "guest" && !form.groupId && <p className="mt-1.5 text-xs font-normal text-white/65">Guest opens only what is shared with them. Choose a role or group to give more.</p>}</div>
            {groups.length > 0 && <div className={LABEL}>Group<div className="mt-1.5"><Select value={form.groupId} onChange={(groupId) => setForm({ ...form, groupId })} options={groupOptions} label="Group" /></div></div>}
            <fieldset className="grid gap-2">
              <legend className={`${LABEL} mb-1`}>Password</legend>
              <label className={`flex min-h-12 cursor-pointer items-center gap-3 border px-3 ${form.mode === "link" ? "border-[#4f9d8f] bg-[#2e7d6f]/15" : "border-white/15"}`}>
                <input type="radio" name="password-mode" checked={form.mode === "link"} onChange={() => setForm({ ...form, mode: "link" })} className="h-4 w-4 accent-[#4f9d8f]" />
                <span><span className="block text-sm">Email them a link to set their password</span><span className="block text-xs text-white/65">The link works once and expires in 72 hours.</span></span>
              </label>
              <label className={`flex min-h-12 cursor-pointer items-center gap-3 border px-3 ${form.mode === "password" ? "border-[#4f9d8f] bg-[#2e7d6f]/15" : "border-white/15"}`}>
                <input type="radio" name="password-mode" checked={form.mode === "password"} onChange={() => setForm({ ...form, mode: "password" })} className="h-4 w-4 accent-[#4f9d8f]" />
                <span className="text-sm">Set a password myself</span>
              </label>
            </fieldset>
            {form.mode === "password" && <PasswordField value={form.password} onChange={(value) => setForm({ ...form, password: value })} />}
          </form>
        </Sheet>
      )}

      {declining && (
        <Sheet
          open
          onOpenChange={(open) => { if (!open) setDeclining(null); }}
          title={`Decline ${declining.request.name}?`}
          description={`${declining.request.email} will not get a login. The To-do for this request is closed.`}
          footer={<button type="button" disabled={busy} onClick={() => { const { request, tell } = declining; run(() => declineAccessRequest(request.id, tell), () => setDeclining(null), "Request declined"); }} className={`${DANGER} w-full`}>{busy ? "Declining…" : "Decline request"}</button>}
        >
          <label className="flex min-h-12 cursor-pointer items-center gap-3 border border-white/15 px-3">
            <input type="checkbox" checked={declining.tell} onChange={(event) => setDeclining({ ...declining, tell: event.target.checked })} className="h-4 w-4 accent-[#4f9d8f]" />
            <span className="text-sm">Send them a short, polite email</span>
          </label>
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
              <p className="mt-1 text-xs text-white/65">Send a new link to set their password (older links stop working), or set one yourself and they are signed out everywhere.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => sendLink(current)} className={SECONDARY}><PiLinkSimple size={15} aria-hidden="true" /> Send a new link</button>
                <button type="button" disabled={busy} onClick={() => { setManaging(null); setPassword({ email: current.email, name: current.name || current.email, value: "" }); }} className={SECONDARY}><PiKey size={15} aria-hidden="true" /> Set password</button>
              </div>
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
          footer={<button type="button" disabled={busy || Boolean(passwordProblem(password.value))} onClick={() => { const { email, value } = password; run(() => setStaffPassword(email, value), (newLogin) => { setPassword(null); setCreated({ email, name: null, kind: "password", password: value, newLogin: Boolean(newLogin) }); }, "Password set"); }} className={`${PRIMARY} w-full`}>{busy ? "Saving…" : "Save password"}</button>}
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

async function copyText(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error("Copy is blocked here. Select it and copy it instead.");
  }
}

/** Shown once after adding someone, sending a new link or setting a password: the link or password, to copy or share. */
function SharePanel({ shared, onDone }: { shared: Shared; onDone: () => void }) {
  if (shared.kind === "password") {
    return (
      <div role="status" className="mt-5 border border-[#4f9d8f]/50 bg-[#2e7d6f]/15 p-4 text-sm">
        <p>{shared.email} can now sign in with the password you set{shared.newLogin ? "" : ", which replaced their old one"}.</p>
        <p className="mt-1 text-white/70">Share it privately. It is shown here only until you leave this page.</p>
        <div className="mt-2 flex items-center gap-2">
          <code className="min-w-0 break-all bg-[#100b28] px-3 py-2 text-sm">{shared.password}</code>
          <button type="button" aria-label="Copy password" onClick={() => void copyText(shared.password, "Password")} className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/20"><PiCopy size={16} /></button>
          <button type="button" onClick={onDone} className="min-h-11 shrink-0 px-3 text-sm text-white/70 hover:text-white">Done</button>
        </div>
      </div>
    );
  }
  const { link } = shared;
  const first = shared.name?.split(" ")[0];
  const message = `${first ? `Hi ${first}, here` : "Here"} is your link to set your password for the Kaara workspace. It works once and expires ${when(link.expiresAt)}.\n${link.url}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(message)}`;
  return (
    <div role="status" className="mt-5 border border-[#4f9d8f]/50 bg-[#2e7d6f]/15 p-4 text-sm">
      <p className="flex items-start gap-2">
        <PiEnvelopeSimple size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-[#7fd0c1]" />
        <span>
          {link.emailed
            ? `We emailed ${shared.email} a link to set ${link.purpose === "invite" ? "their" : "a new"} password.`
            : `The email to ${shared.email} could not be sent. Copy the link below and send it to them yourself.`}
        </span>
      </p>
      <p className="mt-1 text-white/70">It works once, on any device, and expires {when(link.expiresAt)}. It is shown here only until you leave this page.</p>
      <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 basis-full break-all bg-[#100b28] px-3 py-2 text-xs sm:basis-0">{link.url}</code>
        <button type="button" onClick={() => void copyText(link.url, "Link")} className={SECONDARY}><PiCopy size={15} aria-hidden="true" /> Copy</button>
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => {
            // On phones, the share sheet reaches WhatsApp (and anything else) directly.
            if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
              event.preventDefault();
              navigator.share({ text: message }).catch(() => undefined);
            }
          }}
          className={SECONDARY}
        >
          <PiWhatsappLogo size={15} aria-hidden="true" /> Share on WhatsApp
        </a>
        <button type="button" onClick={onDone} className="min-h-11 shrink-0 px-3 text-sm text-white/70 hover:text-white">Done</button>
      </div>
    </div>
  );
}
