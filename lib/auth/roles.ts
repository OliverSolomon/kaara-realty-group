/**
 * Most modules are on or off. SEO & Indexing (search) and Google Ads have levels: the bare id is View, and `:edit` / `:manage` add more.
 * A higher level includes the ones below it (see permissionsFor), so can(staff, "ads") is true for anyone at any level.
 */
export type Module = "leads" | "whatsapp" | "mail" | "posts" | "content" | "search" | "ads" | "design" | "library" | "users";
export const LEVELED_MODULES = ["search", "ads"] as const;
export type LeveledModule = (typeof LEVELED_MODULES)[number];
export type Level = "view" | "edit" | "manage";
export type Permission = Module | `${LeveledModule}:edit` | `${LeveledModule}:manage`;
export type StaffRole = "super_admin" | "admin" | "sales" | "marketing" | "guest";

export const ROLES: { id: StaffRole; label: string; summary: string; permissions: Permission[] }[] = [
  {
    id: "super_admin",
    label: "Super admin",
    summary: "Everything. At least one super admin (or founding owner) always remains.",
    permissions: ["leads", "whatsapp", "mail", "posts", "content", "search:manage", "ads:manage", "design", "library", "users"],
  },
  {
    id: "admin",
    label: "Admin",
    summary: "Every module, and Team: adding people, changing their role or group, and setting passwords.",
    permissions: ["leads", "whatsapp", "mail", "posts", "content", "search:manage", "ads:manage", "design", "library", "users"],
  },
  {
    id: "sales",
    label: "Sales",
    summary: "Leads, WhatsApp and mail.",
    permissions: ["leads", "whatsapp", "mail"],
  },
  {
    id: "marketing",
    label: "Marketing",
    summary: "Posts, content, design and the library. Search and Google Ads at Edit: new ads start paused, spend needs an admin.",
    permissions: ["posts", "content", "search:edit", "ads:edit", "design", "library"],
  },
  {
    id: "guest",
    label: "Guest",
    summary: "Only the articles and designs shared with them.",
    permissions: [],
  },
];

export const isStaffRole = (value: unknown): value is StaffRole => ROLES.some((role) => role.id === value);
export const roleLabel = (role: StaffRole) => ROLES.find((item) => item.id === role)?.label ?? role;

export const PERMISSIONS: { id: Module; label: string; summary: string; levels?: Record<Level, string> }[] = [
  { id: "leads", label: "Leads", summary: "The lead inbox, lead details and notes." },
  { id: "whatsapp", label: "WhatsApp Leads", summary: "WhatsApp conversations and click tracking." },
  { id: "mail", label: "Mail", summary: "The shared mailboxes." },
  { id: "posts", label: "Posts", summary: "Social posts and scheduling." },
  { id: "content", label: "Content", summary: "Website pages, listings and articles." },
  {
    id: "search",
    label: "SEO & Indexing",
    summary: "Google Search Console and Analytics reports, indexing and the daily crawl check.",
    levels: {
      view: "See the reports and crawl checks.",
      edit: "Also resubmit sitemaps, inspect pages in Google, send pages to Bing and run the crawl check.",
      manage: "Also connect Search Console and Analytics, and replace the service account key.",
    },
  },
  {
    id: "ads",
    label: "Google Ads",
    summary: "Campaigns, ads, keywords, budgets and their results.",
    levels: {
      view: "See campaigns and results.",
      edit: "Also add keywords and exclusions, and create ads and campaigns (always paused).",
      manage: "Also turn things on or off, change budgets and bids, launch campaigns and connect the Ads account.",
    },
  },
  { id: "design", label: "Design", summary: "The design studio." },
  { id: "library", label: "Library", summary: "Photos and videos." },
  { id: "users", label: "Team", summary: "Adding staff, changing roles and groups, and setting passwords." },
];

export const LEVELS: { id: Level; label: string }[] = [
  { id: "view", label: "View" },
  { id: "edit", label: "Edit" },
  { id: "manage", label: "Manage" },
];

const isLeveled = (value: unknown): value is LeveledModule => LEVELED_MODULES.includes(value as LeveledModule);

/** The permission id for a module at a level: "search" is View, "search:edit" and "search:manage" the others. */
export const levelPermission = (module: LeveledModule, level: Level): Permission => (level === "view" ? module : `${module}:${level}`);

export const isPermission = (value: unknown): value is Permission => {
  if (PERMISSIONS.some((item) => item.id === value)) return true;
  if (typeof value !== "string") return false;
  const [module, level] = value.split(":");
  return isLeveled(module) && (level === "edit" || level === "manage");
};

/** "SEO & Indexing · Edit" for a leveled permission, the module's label otherwise. */
export function permissionLabel(id: Permission) {
  const [module, level = "view"] = id.split(":");
  const label = PERMISSIONS.find((item) => item.id === module)?.label ?? module;
  return isLeveled(module) ? `${label} · ${LEVELS.find((item) => item.id === level)?.label ?? level}` : label;
}

/** Who is asking: a bare role, or a signed-in person whose group may override the role. */
export type Subject = StaffRole | { role: StaffRole; permissions?: Permission[] | null };

/** Everything granted, with each leveled module's lower levels filled in ("ads:manage" also gives "ads:edit" and "ads"). */
export function permissionsFor(subject: Subject): Permission[] {
  const role = typeof subject === "string" ? subject : subject.role;
  const granted = typeof subject !== "string" && subject.permissions ? subject.permissions : ROLES.find((item) => item.id === role)?.permissions ?? [];
  const all = new Set<Permission>(granted);
  for (const permission of granted) {
    const [module, level] = permission.split(":");
    if (!isLeveled(module) || !level) continue;
    all.add(module);
    if (level === "manage") all.add(`${module}:edit`);
  }
  return [...all];
}

/** The highest level someone has on a leveled module, or null. */
export function levelFor(subject: Subject | Permission[], module: LeveledModule): Level | null {
  const granted = Array.isArray(subject) ? subject : permissionsFor(subject);
  if (granted.includes(`${module}:manage`)) return "manage";
  if (granted.includes(`${module}:edit`)) return "edit";
  return granted.includes(module) ? "view" : null;
}

export function can(subject: Subject, needed: Permission | Permission[]) {
  const granted = permissionsFor(subject);
  return (Array.isArray(needed) ? needed : [needed]).some((permission) => granted.includes(permission));
}

/** Workspace → Integrations: anyone using a module that depends on a connection sees it; changing one needs more. */
export const INTEGRATIONS_VISIBLE_TO: Permission[] = ["search", "ads", "whatsapp", "mail", "posts", "content", "users"];

const HOME: [Permission, string][] = [
  ["leads", "/admin"],
  ["posts", "/admin/posts"],
  ["content", "/admin/content"],
];

/** Where a person lands, and where they are sent from a page their role does not include. */
export function homeFor(subject: Subject) {
  return HOME.find(([permission]) => can(subject, permission))?.[1] ?? "/admin/shared";
}
