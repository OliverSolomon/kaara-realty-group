import { INTEGRATIONS_VISIBLE_TO, type Permission } from "@/lib/auth/roles";

export type NavIcon =
  | "leads"
  | "whatsapp"
  | "mail"
  | "tasks"
  | "shared"
  | "forms"
  | "listings"
  | "content"
  | "blog"
  | "library"
  | "settings"
  | "posts"
  | "design"
  | "search"
  | "analytics"
  | "ads"
  | "google"
  | "team"
  | "integrations"
  | "notifications"
  | "account";

export type NavGroup = "website" | "marketing" | "workspace";

/** Sidebar sections. Pages without a group are the everyday ones and stay pinned at the top. */
export const NAV_GROUPS: { id: NavGroup; label: string }[] = [
  { id: "website", label: "Website" },
  { id: "marketing", label: "Marketing" },
  { id: "workspace", label: "Team & settings" },
];

/**
 * Every workspace page, in menu order. `permission` hides the page from anyone without it (the pages and APIs check
 * again on the server). Pages without one are personal.
 */
export const NAV: { href: string; label: string; icon: NavIcon; permission?: Permission | Permission[]; group?: NavGroup }[] = [
  { href: "/admin", label: "Leads", icon: "leads", permission: "leads" },
  { href: "/admin/whatsapp", label: "WhatsApp Leads", icon: "whatsapp", permission: "whatsapp" },
  { href: "/admin/mail", label: "Mail", icon: "mail", permission: "mail" },
  { href: "/admin/tasks", label: "To-dos", icon: "tasks" },
  { href: "/admin/shared", label: "Shared", icon: "shared" },
  { href: "/admin/forms", label: "Forms", icon: "forms", permission: "leads" },
  { href: "/admin/content/property", label: "Listings", icon: "listings", permission: "content" },
  { href: "/admin/content", label: "Content", icon: "content", permission: "content", group: "website" },
  { href: "/admin/content/post", label: "Market Insights", icon: "blog", permission: "content", group: "website" },
  { href: "/admin/library", label: "Library", icon: "library", permission: "library", group: "website" },
  { href: "/admin/content/generalSettings/generalSettings", label: "Site settings", icon: "settings", permission: "content", group: "website" },
  { href: "/admin/posts", label: "Social posts", icon: "posts", permission: "posts", group: "marketing" },
  { href: "/admin/design", label: "Design", icon: "design", permission: "design", group: "marketing" },
  { href: "/admin/search", label: "SEO & Indexing", icon: "search", permission: "search", group: "marketing" },
  { href: "/admin/analytics", label: "Analytics", icon: "analytics", permission: "search", group: "marketing" },
  { href: "/admin/ads", label: "Google Ads", icon: "ads", permission: "ads", group: "marketing" },
  { href: "/admin/team", label: "Team", icon: "team", permission: "users", group: "workspace" },
  // The Google connection, WhatsApp and email keys, mailboxes and the rest; /admin/google opens from here.
  { href: "/admin/integrations", label: "Integrations", icon: "integrations", permission: INTEGRATIONS_VISIBLE_TO, group: "workspace" },
  { href: "/admin/account", label: "Your account", icon: "account", group: "workspace" },
];
