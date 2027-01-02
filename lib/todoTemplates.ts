import type { ChecklistItem } from "@/lib/todos";

/**
 * Starter set-ups for To-dos, for the way Kaara works: luxury sales, owner resales and short stays in Nairobi's prime
 * neighbourhoods, with every listing vetted before it goes live. Picking one makes an ordinary category the team owns
 * and edits. To-dos keep the checklist they were made with, so editing the category later never changes existing ones.
 */
export interface TodoTemplate {
  id: string;
  name: string;
  blurb: string;
  /** Key into the icon map in the To-dos set-up screen. */
  icon: string;
  color: string;
  kinds: string[];
  publishHint: boolean;
  checklist: ChecklistItem[];
}

const item = (id: string, label: string, type: ChecklistItem["type"], required = true, extra: Partial<ChecklistItem> = {}): ChecklistItem => ({ id, label, type, required, kinds: [], ...extra });

export const TODO_TEMPLATES: TodoTemplate[] = [
  {
    id: "listing-intake",
    name: "New listing intake",
    blurb: "Take on a home for sale, an owner resale or a short stay, and get it ready for the website.",
    icon: "house",
    color: "#4f9d8f",
    kinds: ["Sale", "Resale", "Stay"],
    publishHint: true,
    checklist: [
      item("owner", "Owner, developer or agent name and phone", "text"),
      item("mandate", "Owner's written consent to list and market", "check"),
      item("location", "Building, neighbourhood and map pin", "link"),
      item("price", "Asking price", "number", true, { kinds: ["Sale", "Resale"] }),
      item("rate", "Nightly rate", "number", true, { kinds: ["Stay"] }),
      item("photos", "Photos of every room and the amenities", "photos", true, { min: 10 }),
      item("video", "Walk-through video", "check", false),
      item("amenities", "Amenities and service charge noted", "text"),
      item("description", "Short and long description written", "check"),
    ],
  },
  {
    id: "vetting",
    name: "Title and document vetting",
    blurb: "The checks done on every listing before it is published as owner-vetted.",
    icon: "shield",
    color: "#d8c07a",
    kinds: ["Sale", "Resale"],
    publishHint: true,
    checklist: [
      item("search", "Official title search done", "check"),
      item("identity", "Seller's identity matches the title", "check"),
      item("rates", "Land rates and rent clearance confirmed", "check"),
      item("approvals", "Approved building plans and occupation certificate seen", "check"),
      item("developer", "Developer track record checked", "check", true, { kinds: ["Sale"] }),
      item("advocate", "Advocate for the sale agreement named", "text", false),
      item("documents", "Verification documents uploaded to the listing", "check"),
    ],
  },
  {
    id: "viewing",
    name: "Private viewing",
    blurb: "Book a viewing, confirm it with the owner and the client, and record how it went.",
    icon: "walk",
    color: "#7b61ff",
    kinds: ["Buyer", "Investor", "Guest"],
    publishHint: false,
    checklist: [
      item("client", "Client name and phone", "text"),
      item("date", "Viewing date and time", "date"),
      item("access", "Owner or building management confirmed access", "check"),
      item("reminder", "Client reminded the day before", "check"),
      item("pin", "Meeting point or map pin sent", "link", false),
      item("feedback", "Feedback after the viewing recorded", "text"),
    ],
  },
  {
    id: "shoot",
    name: "Photo and video shoot",
    blurb: "Plan a shoot, get it done, and have the pictures ready for the listing and social.",
    icon: "camera",
    color: "#3f6fb5",
    kinds: [],
    publishHint: false,
    checklist: [
      item("date", "Shoot date booked with the owner", "date"),
      item("staged", "Rooms staged and lights on", "check"),
      item("photos", "Edited photos in the Library", "photos", true, { min: 10 }),
      item("video", "Video or reel edited", "check", false),
      item("drone", "Drone or exterior shots", "check", false),
      item("assigned", "Photos assigned to the listing", "check"),
    ],
  },
  {
    id: "enquiry",
    name: "Follow up an enquiry",
    blurb: "From the first message to a viewing or an offer, for a website or WhatsApp lead.",
    icon: "handshake",
    color: "#f0a08a",
    kinds: ["Buyer", "Investor", "Guest"],
    publishHint: false,
    checklist: [
      item("contacted", "Replied within the hour", "check"),
      item("budget", "Budget", "number"),
      item("areas", "Preferred neighbourhoods", "text", false),
      item("finance", "Cash, mortgage or payment plan", "text", false, { kinds: ["Buyer", "Investor"] }),
      item("dates", "Stay dates and number of guests", "text", true, { kinds: ["Guest"] }),
      item("shortlist", "Shortlist of listings sent", "check"),
      item("next", "Next step agreed (viewing, offer or booking)", "text"),
    ],
  },
  {
    id: "stay-turnover",
    name: "Short-stay check-in",
    blurb: "Get a short-stay residence ready, welcome the guest and hand over the keys.",
    icon: "key",
    color: "#b5654a",
    kinds: ["Stay"],
    publishHint: false,
    checklist: [
      item("booking", "Booking and payment confirmed", "check"),
      item("dates", "Check-in date and time", "date"),
      item("cleaned", "Cleaned and linen changed", "check"),
      item("supplies", "Toiletries, Wi-Fi details and house rules in place", "check"),
      item("security", "Guest's details given to building security", "check"),
      item("keys", "Keys or access code handed over", "check"),
      item("review", "Guest asked for feedback after the stay", "check", false),
    ],
  },
];
