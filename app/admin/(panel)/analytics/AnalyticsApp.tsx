"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { PiArrowDown, PiArrowsClockwise, PiArrowUp, PiDownloadSimple } from "react-icons/pi";
import { HelpTip } from "@/components/admin/Tooltip";
import AiReferrals from "@/components/admin/google/AiReferrals";
import { plainChannel } from "@/components/admin/google/plain";
import { Card, LABEL, NotConnected, Notice, PageHead, SECONDARY, Stat, api, n0, pct } from "@/components/admin/google/ui";

type Named = Record<string, string | number>;
type Result<T> = { data?: T; error?: string; notConnected?: boolean };
type Totals = Record<string, number>;
type Overview = {
  granularity: "day" | "week";
  totals: { current: Totals | null; previous: Totals | null };
  trend: { x: string; users: number; sessions: number; enquiries: number }[];
  when: { day: number; hour: number; sessions: number; enquiries: number }[];
};
type Perf = { startDate: string; endDate: string; rows: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[] };
type Report = {
  days: number;
  range: { start: string; end: string; previousStart: string; previousEnd: string };
  overview: Result<Overview>;
  who: Result<Record<"country" | "city" | "language" | "device" | "newReturning", Named[]>>;
  tech: Result<Record<"os" | "browser" | "screen" | "age" | "gender" | "model", Named[]>>;
  find: Result<Record<"channels" | "sourceMedium" | "referrers" | "campaigns", Named[]>>;
  look: Result<Record<"pages" | "landing" | "listings" | "searchTerms" | "areas" | "beds" | "kinds", Named[]>>;
  actions: Result<Record<"events" | "byChannel" | "byDevice", Named[]>>;
  queries: Result<Perf>;
  pages: Result<Perf>;
};

const PERIODS = [
  { days: 7, label: "7 days" },
  { days: 28, label: "28 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "12 months" },
];

/** The explanations behind every ⓘ on this page, in one place so the wording stays consistent. */
const HELP = {
  profile: "A summary of the numbers below in plain sentences. Shares are of the visitors Google Analytics could place; people who declined cookies are not counted.",
  users: "Different people who visited. Someone visiting on their phone and later on a laptop may count twice.",
  newUsers: "People visiting the website for the first time in this period.",
  sessions: "Visits. One person can visit several times; a visit ends after 30 minutes without activity.",
  engaged: "Visits where someone stayed at least 10 seconds, looked at two or more pages, or sent an enquiry. The rest left almost straight away.",
  time: "On average, how long each person actively looked at the website (with the page open in front of them) during this period.",
  views: "Pages opened in total, counting every page of every visit.",
  enquiries: "Enquiries are the actions marked as key events in Google Analytics: enquiry and contact forms sent, and WhatsApp, phone and email taps.",
  enquiryRate: "Out of every 100 visits, how many led to at least one enquiry.",
  trend: "How visitors, visits and enquiries changed over the period. Hover or tap the chart to see a single day or week.",
  country: "Where visitors were when they opened the website, worked out by Google from their internet connection.",
  city: "The town or city, where Google can tell. Mobile networks sometimes place people in the nearest large city.",
  language: "The language set on the visitor’s phone or browser, not the language they chose on the website.",
  device: "Whether people used a phone, a computer or a tablet.",
  newReturning: "First visit means they had never been to the website before. Came back means they had visited before on the same device.",
  os: "The phone or computer system: Android, iPhone (iOS), Windows, Mac and so on.",
  browser: "The app used to open the website, such as Chrome or Safari.",
  screen: "The screen size in pixels. Useful for the web team when checking how pages look.",
  ageGender: "Age and gender come from Google’s own estimate for people signed in to Google. Google only shows this once enough visitors with Google Signals are counted, to protect privacy.",
  channels: "The broad route people took to reach the website.",
  sourceMedium: "The exact website or app that sent each visit, and how (organic = free search results, cpc = ads, referral = a link).",
  referrers: "Other websites with a link to ours that people clicked, such as property portals, directories or partners.",
  campaigns: "Visits from links tagged with a campaign name, such as a Google Ads campaign or a newsletter.",
  queries: "The words people typed into Google before the website appeared in their results. Search Console data is about two days behind.",
  scPages: "The pages of the website that appeared in Google, and how often each was clicked.",
  clicks: "How many times someone clicked through to the website from a Google search result.",
  shown: "How many times the website appeared in someone’s Google results, whether or not they clicked.",
  position: "Where the website usually appears in Google’s results: 1 is the top, 10 is the bottom of the first page.",
  pages: "The most viewed pages. Time on page is the average time someone actively looked at it.",
  landing: "The first page someone saw on each visit, and how many enquiries those visits led to.",
  leaveQuickly: "Pages that are often the first one seen but where most visitors leave without doing anything. Worth checking the photos, price and description.",
  listings: "Views of each listing page, with its area, bedrooms and type from the listing in Content.",
  interest: "Listing views added up by area, number of bedrooms and type, to show what people are most interested in.",
  searchTerms: "Words typed into a search box on the website. Empty if the website has no search box Google can see.",
  events: "Everything Google Analytics records people doing on the website.",
  enquiryMix: "The enquiry-type actions, split by where the visitor came from or the device they used.",
  when: "When people visit, by day of the week and hour, in the Google Analytics property’s time zone. Darker squares mean more visits.",
};

const EVENTS: Record<string, string> = {
  generate_lead: "Enquiry form sent",
  whatsapp_tap: "WhatsApp tapped",
  phone_tap: "Phone number tapped",
  email_tap: "Email address tapped",
  page_view: "Page opened",
  session_start: "Visit started",
  first_visit: "First ever visit",
  user_engagement: "Spent time on a page",
  scroll: "Scrolled to the bottom",
  click: "Clicked a link to another website",
  view_search_results: "Searched the website",
  file_download: "Downloaded a file",
  form_start: "Started filling in a form",
  form_submit: "Submitted a form",
  video_start: "Started a video",
  video_progress: "Watched part of a video",
  video_complete: "Watched a video to the end",
};
const ENQUIRY_EVENTS = ["generate_lead", "whatsapp_tap", "phone_tap", "email_tap"];
const plainEvent = (name: string) => EVENTS[name] ?? name.replace(/_/g, " ");
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DEVICES: Record<string, string> = { mobile: "Phone", desktop: "Computer", tablet: "Tablet", "smart tv": "TV" };
const plainDevice = (d: string) => DEVICES[d.toLowerCase()] ?? d;
const RETURNING: Record<string, string> = { new: "First visit", returning: "Came back" };
const GENDER: Record<string, string> = { male: "Men", female: "Women", unknown: "Not known" };
const notSet = (v: string) => !v || v === "(not set)" || v === "(other)";

/** "2026-12-04" as "4 Dec 2026". Plain calendar dates, read as UTC to keep the day. */
const gbDay = (iso?: string, year = true) =>
  iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" }) : (iso ?? "");
const num = (v: unknown) => Number(v) || 0;
const duration = (seconds: number) => {
  if (!seconds || !Number.isFinite(seconds)) return "0s";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`;
};
const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const sum = (rows: Named[], key: string) => rows.reduce((a, r) => a + num(r[key]), 0);
const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** Downloads rows as a CSV file (opens in Excel or Google Sheets). */
function downloadCsv(file: string, headers: string[], rows: (string | number)[][]) {
  const cell = (v: string | number) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers, ...rows].map((r) => r.map(cell).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${file}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function CsvButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex min-h-9 items-center gap-1 px-2 text-xs text-white/60 underline-offset-2 hover:underline">
      <PiDownloadSimple size={14} aria-hidden="true" /> CSV
    </button>
  );
}

/** A failed or unconnected section, with what to do about it. */
function Failure({ result, canManage }: { result: Result<unknown>; canManage: boolean }) {
  if (!result.error) return null;
  return result.notConnected ? <NotConnected message={result.error} canFix={canManage} /> : <Notice tone="error">{result.error}</Notice>;
}

function Section({ id, title, lead, children }: { id: string; title: string; lead: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-10">
      <h2 id={id} className="font-serif text-2xl">
        {title}
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-white/60">{lead}</p>
      {children}
    </section>
  );
}

type Col = { key: string; label: string; help?: string; format?: (row: Named) => string; value?: (row: Named) => number };

/**
 * A ranked table with a bar on the first number column, the share of the total beside it, the top rows shown and the
 * rest behind "Show all", and a CSV download of every row.
 */
function Breakdown({
  title,
  help,
  rows,
  head,
  label,
  text,
  cols,
  file,
  limit = 8,
  empty = "No data for this period yet.",
  showShare = false,
  className = "",
}: {
  title: string;
  help?: string;
  rows: Named[];
  head: string;
  label: (row: Named) => ReactNode;
  text?: (row: Named) => string;
  cols: Col[];
  file: string;
  limit?: number;
  empty?: ReactNode;
  showShare?: boolean;
  className?: string;
}) {
  const [all, setAll] = useState(false);
  const valueOf = (c: Col, r: Named) => (c.value ? c.value(r) : num(r[c.key]));
  const shown = all ? rows : rows.slice(0, limit);
  const lead = cols[0];
  const max = Math.max(1, ...rows.map((r) => valueOf(lead, r)));
  const total = rows.reduce((a, r) => a + valueOf(lead, r), 0);
  const plain = (r: Named) => (text ? text(r) : String(label(r)));
  return (
    <Card
      title={title}
      help={help}
      className={className}
      aside={rows.length > 0 && <CsvButton onClick={() => downloadCsv(file, [head, ...cols.map((c) => c.label)], rows.map((r) => [plain(r), ...cols.map((c) => (c.format ? c.format(r) : valueOf(c, r)))]))} />}
    >
      {!rows.length ? (
        <p className="text-sm text-white/50">{empty}</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[360px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-[0.1em] text-white/45">
                  <Th>{head}</Th>
                  {cols.map((c, i) => (
                    <Th key={c.key} help={c.help} right={i > 0} wide={i === 0}>
                      {c.label}
                    </Th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {shown.map((r, i) => (
                  <tr key={`${plain(r)}-${i}`}>
                    <td className="max-w-[240px] py-2 pr-3 align-top">{label(r)}</td>
                    {cols.map((c, j) =>
                      j === 0 ? (
                        <td key={c.key} className="py-2 pr-3 align-top">
                          <div className="flex items-center gap-2">
                            <span className="h-2 shrink-0 rounded-r-[4px] bg-[#4f9d8f]" style={{ width: `${Math.max(valueOf(c, r) ? 3 : 0, (valueOf(c, r) / max) * 70)}%` }} aria-hidden />
                            <span className="whitespace-nowrap tabular-nums">
                              {c.format ? c.format(r) : n0(valueOf(c, r))}
                              {showShare && <span className="ml-1 text-xs text-white/45">{share(valueOf(c, r), total)}%</span>}
                            </span>
                          </div>
                        </td>
                      ) : (
                        <td key={c.key} className="whitespace-nowrap py-2 text-right align-top tabular-nums">
                          {c.format ? c.format(r) : n0(valueOf(c, r))}
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > limit && (
            <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 min-h-9 text-xs text-white/60 underline underline-offset-2">
              {all ? "Show fewer" : `Show all ${rows.length}`}
            </button>
          )}
        </>
      )}
    </Card>
  );
}

function Th({ children, help, right, wide }: { children: string; help?: string; right?: boolean; wide?: boolean }) {
  return (
    <th className={`py-2 font-normal ${right ? "text-right" : ""} ${wide ? "w-[38%]" : ""}`}>
      <span className={`inline-flex items-center gap-0.5 ${right ? "justify-end" : ""}`}>
        {children}
        {help && <HelpTip label={children.toLowerCase()}>{help}</HelpTip>}
      </span>
    </th>
  );
}

/** Change against the previous period, in plain words. */
function Delta({ now, before, days }: { now: number; before: number | undefined; days: number }) {
  if (before === undefined) return null;
  const span = days === 365 ? "12 months" : `${days} days`;
  if (!before) return <span>{now ? `New this period (none in the ${span} before)` : `Same as the ${span} before`}</span>;
  const change = (now - before) / before;
  if (Math.abs(change) < 0.005) return <span>Same as the {span} before</span>;
  const up = change > 0;
  const Icon = up ? PiArrowUp : PiArrowDown;
  return (
    <span className="inline-flex items-center gap-0.5">
      <Icon size={11} aria-hidden="true" />
      {up ? "Up" : "Down"} {Math.abs(change * 100).toFixed(0)}% on the {span} before
    </span>
  );
}

/** A single-measure line chart with a hover or tap readout. One chart per measure, so each keeps its own scale. */
function TrendChart({ title, help, points, week }: { title: string; help?: string; points: { x: string; y: number }[]; week: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = points.reduce((a, p) => a + p.y, 0);
  if (points.length < 2)
    return (
      <div className="border border-white/10 bg-[#171232] p-3">
        <p className={LABEL}>{title}</p>
        <p className="mt-2 text-sm text-white/50">Not enough data yet.</p>
      </div>
    );
  const max = Math.max(1, ...points.map((p) => p.y));
  const w = 300;
  const h = 90;
  const xAt = (i: number) => (i / (points.length - 1)) * w;
  const yAt = (v: number) => h - (v / max) * (h - 6) - 2;
  const d = points.map((p, i) => `${i ? "L" : "M"}${xAt(i).toFixed(1)},${yAt(p.y).toFixed(1)}`).join(" ");
  const active = hover !== null ? points[hover] : null;
  const when = (x: string) => (week ? `Week of ${gbDay(x)}` : gbDay(x));
  const pick = (clientX: number, rect: DOMRect) => setHover(Math.max(0, Math.min(points.length - 1, Math.round(((clientX - rect.left) / rect.width) * (points.length - 1)))));
  return (
    <figure className="border border-white/10 bg-[#171232] p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className={`${LABEL} flex items-center gap-1`}>
          {title}
          {help && <HelpTip label={title.toLowerCase()}>{help}</HelpTip>}
        </p>
        <p className="text-right text-xs tabular-nums text-white/60" aria-live="polite">
          {active ? (
            <>
              <span className="font-semibold text-white">{n0(active.y)}</span> · {when(active.x)}
            </>
          ) : (
            <>
              <span className="font-semibold text-white">{n0(total)}</span> in total
            </>
          )}
        </p>
      </div>
      <div
        className="relative mt-2 h-24 touch-none select-none"
        onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setHover(null)}
      >
        <svg viewBox={`0 0 ${w} ${h}`} className="h-full w-full" preserveAspectRatio="none" role="img" aria-label={`${title}: ${n0(total)} from ${when(points[0].x)} to ${when(points[points.length - 1].x)}, highest ${n0(max)}`}>
          <line x1="0" x2={w} y1={h - 2} y2={h - 2} stroke="#ffffff" strokeOpacity="0.12" vectorEffect="non-scaling-stroke" />
          <path d={`${d} L${w},${h - 2} L0,${h - 2} Z`} fill="#4f9d8f" opacity="0.18" />
          <path d={d} fill="none" stroke="#7fd0c1" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {hover !== null && <line x1={xAt(hover)} x2={xAt(hover)} y1="0" y2={h} stroke="#ffffff" strokeOpacity="0.35" vectorEffect="non-scaling-stroke" />}
        </svg>
        {hover !== null && (
          <span
            className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#171232] bg-[#7fd0c1]"
            style={{ left: `${(xAt(hover) / w) * 100}%`, top: `${(yAt(points[hover].y) / h) * 100}%` }}
            aria-hidden
          />
        )}
        <span className="pointer-events-none absolute right-0 top-0 text-[10px] tabular-nums text-white/40">{n0(max)}</span>
      </div>
      <figcaption className="mt-1 flex justify-between text-xs text-white/45">
        <span>{gbDay(points[0].x, false)}</span>
        <span>{gbDay(points[points.length - 1].x, false)}</span>
      </figcaption>
    </figure>
  );
}

/** Visits by weekday (rows, Monday first) and hour (columns), darker for more. */
function Heatmap({ cells }: { cells: Overview["when"] }) {
  const grid = new Map(cells.map((c) => [`${c.day}-${c.hour}`, c]));
  const max = Math.max(1, ...cells.map((c) => c.sessions));
  const byDay = WEEK_ORDER.map((d) => ({ d, n: cells.filter((c) => c.day === d).reduce((a, c) => a + c.sessions, 0) }));
  const byHour = Array.from({ length: 24 }, (_, h) => ({ h, n: cells.filter((c) => c.hour === h).reduce((a, c) => a + c.sessions, 0) }));
  const topDay = [...byDay].sort((a, b) => b.n - a.n)[0];
  const topHour = [...byHour].sort((a, b) => b.n - a.n)[0];
  if (!cells.length) return <p className="text-sm text-white/50">No data for this period yet.</p>;
  return (
    <>
      <p className="text-sm text-white/70">
        Busiest day: <strong className="font-semibold">{DAYS[topDay.d]}</strong>. Busiest hour: <strong className="font-semibold">{hourLabel(topHour.h)} to {hourLabel((topHour.h + 1) % 24)}</strong>.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[560px] border-separate border-spacing-[2px] text-[10px]">
          <thead>
            <tr>
              <th className="w-10" />
              {Array.from({ length: 24 }, (_, h) => (
                <th key={h} scope="col" className="font-normal text-white/45">
                  {h % 3 === 0 ? String(h).padStart(2, "0") : ""}
                </th>
              ))}
              <th scope="col" className="pl-2 text-right font-normal text-white/45">
                Visits
              </th>
            </tr>
          </thead>
          <tbody>
            {byDay.map(({ d, n }) => (
              <tr key={d}>
                <th scope="row" className="pr-1 text-left font-normal text-white/60">
                  {DAYS[d].slice(0, 3)}
                </th>
                {Array.from({ length: 24 }, (_, h) => {
                  const c = grid.get(`${d}-${h}`);
                  const v = c?.sessions ?? 0;
                  return (
                    <td
                      key={h}
                      title={`${DAYS[d]} ${hourLabel(h)}–${hourLabel((h + 1) % 24)}: ${n0(v)} visit${v === 1 ? "" : "s"}${c?.enquiries ? `, ${n0(c.enquiries)} enquir${c.enquiries === 1 ? "y" : "ies"}` : ""}`}
                      className="h-5 rounded-[3px]"
                      style={{ background: v ? `rgba(79, 157, 143, ${(0.1 + 0.9 * (v / max)).toFixed(2)})` : "rgba(255, 255, 255, 0.05)" }}
                    />
                  );
                })}
                <td className="pl-2 text-right tabular-nums text-white/60">{n0(n)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex items-center gap-2 text-[10px] text-white/45" aria-hidden>
        Fewer
        <span className="h-2 w-20 rounded-[3px]" style={{ background: "linear-gradient(to right, rgba(79,157,143,0.1), rgba(79,157,143,1))" }} />
        More
      </div>
    </>
  );
}

/** Enquiry-type events as a table: rows are channels or devices, columns the kinds of enquiry. */
function EnquiryMix({ title, rows, dim, plain, file }: { title: string; rows: Named[]; dim: string; plain: (s: string) => string; file: string }) {
  const kinds = ENQUIRY_EVENTS.filter((e) => rows.some((r) => r.eventName === e));
  const groups = new Map<string, Record<string, number>>();
  for (const r of rows) {
    const g = groups.get(String(r[dim])) ?? {};
    g[String(r.eventName)] = (g[String(r.eventName)] ?? 0) + num(r.eventCount);
    groups.set(String(r[dim]), g);
  }
  const list = [...groups.entries()].map(([name, g]) => ({ name, g, total: Object.values(g).reduce((a, b) => a + b, 0) })).sort((a, b) => b.total - a.total);
  return (
    <Card
      title={title}
      help={HELP.enquiryMix}
      aside={list.length > 0 && <CsvButton onClick={() => downloadCsv(file, [title, ...kinds.map(plainEvent), "Total"], list.map((l) => [plain(l.name), ...kinds.map((k) => l.g[k] ?? 0), l.total]))} />}
    >
      {!list.length ? (
        <p className="text-sm text-white/50">No enquiries recorded in this period yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-[0.1em] text-white/45">
                <th className="py-2 font-normal">{title.replace(/^Enquiries by /, "")}</th>
                {kinds.map((k) => (
                  <th key={k} className="py-2 text-right font-normal">
                    {plainEvent(k)}
                  </th>
                ))}
                <th className="py-2 text-right font-normal">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {list.map((l) => (
                <tr key={l.name}>
                  <td className="py-2 pr-3" title={l.name}>
                    {plain(l.name)}
                  </td>
                  {kinds.map((k) => (
                    <td key={k} className="py-2 text-right tabular-nums">
                      {n0(l.g[k] ?? 0)}
                    </td>
                  ))}
                  <td className="py-2 text-right font-semibold tabular-nums">{n0(l.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/** The numbers below, read into plain sentences. Each sentence is left out when its data is missing. */
function profileSentences(r: Report): string[] {
  const out: string[] = [];
  const who = r.who.data;
  const find = r.find.data;
  const look = r.look.data;
  const tech = r.tech.data;
  const overview = r.overview.data;
  const actions = r.actions.data;

  if (who?.device.length) {
    const total = sum(who.device, "totalUsers");
    const [a, b] = who.device;
    const sa = share(num(a.totalUsers), total);
    out.push(
      sa >= 55
        ? `Most visitors are on a ${plainDevice(String(a.deviceCategory)).toLowerCase()} (${sa}%).`
        : `Visitors are split between ${plainDevice(String(a.deviceCategory)).toLowerCase()} (${sa}%)${b ? ` and ${plainDevice(String(b.deviceCategory)).toLowerCase()} (${share(num(b.totalUsers), total)}%)` : ""}.`,
    );
  }
  if (who?.city.length || who?.country.length) {
    const cities = (who.city ?? []).filter((c) => !notSet(String(c.city)));
    const countries = who.country ?? [];
    const cTotal = sum(countries, "totalUsers");
    const topCity = cities[0];
    const topCountry = countries.find((c) => !notSet(String(c.country)));
    const parts: string[] = [];
    if (topCity) parts.push(`The biggest group is in ${topCity.city}, ${topCity.country} (${share(num(topCity.totalUsers), sum(who.city, "totalUsers"))}% of visitors Google could place)`);
    if (topCountry && cTotal) {
      const abroad = 100 - share(num(topCountry.totalUsers), cTotal);
      const second = countries.filter((c) => c !== topCountry && !notSet(String(c.country)))[0];
      if (abroad >= 5) parts.push(`${abroad}% visit from outside ${topCountry.country}${second ? `, most of them from ${second.country}` : ""}`);
    }
    if (parts.length) out.push(`${parts.join("; ")}.`);
  }
  if (find?.channels.length) {
    const total = sum(find.channels, "sessions");
    const [a, b] = find.channels;
    out.push(`Most visits arrive from ${plainChannel(String(a.sessionDefaultChannelGroup)).toLowerCase()} (${share(num(a.sessions), total)}%)${b ? `, then ${plainChannel(String(b.sessionDefaultChannelGroup)).toLowerCase()} (${share(num(b.sessions), total)}%)` : ""}.`);
  }
  const topQuery = r.queries.data?.rows?.[0]?.keys?.[0];
  if (topQuery) out.push(`On Google, the search that brings the most clicks is “${topQuery}”.`);
  if (look?.areas.length || look?.beds.length) {
    const area = look.areas[0]?.name;
    const bed = look.beds.find((b) => /bedroom|studio/i.test(String(b.name)))?.name;
    const kind = look.kinds[0]?.name;
    if (area || bed)
      out.push(`Listing views lean towards ${bed ? `${String(bed).toLowerCase()} homes` : "homes"}${area ? ` in ${area}` : ""}${kind ? ` (${String(kind).toLowerCase()})` : ""}.`);
  }
  if (who?.newReturning.length) {
    const total = sum(who.newReturning, "totalUsers");
    const fresh = who.newReturning.find((x) => x.newVsReturning === "new");
    if (fresh && total) out.push(`${share(num(fresh.totalUsers), total)}% are visiting for the first time.`);
  }
  if (tech) {
    const ages = tech.age.filter((a) => !notSet(String(a.userAgeBracket)) && a.userAgeBracket !== "unknown");
    const genders = tech.gender.filter((g) => g.userGender === "male" || g.userGender === "female");
    const topAge = [...ages].sort((a, b) => num(b.totalUsers) - num(a.totalUsers))[0];
    const gTotal = sum(genders, "totalUsers");
    const topGender = genders[0];
    if (topAge || topGender)
      out.push(
        `Where Google can tell, ${[topAge ? `the largest age group is ${topAge.userAgeBracket}` : "", topGender && gTotal ? `${share(num(topGender.totalUsers), gTotal)}% are ${GENDER[String(topGender.userGender)].toLowerCase()}` : ""].filter(Boolean).join(" and ")}.`,
      );
  }
  if (overview?.when.length) {
    const byDay = new Map<number, number>();
    const byHour = new Map<number, number>();
    for (const c of overview.when) {
      byDay.set(c.day, (byDay.get(c.day) ?? 0) + c.sessions);
      byHour.set(c.hour, (byHour.get(c.hour) ?? 0) + c.sessions);
    }
    const day = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0];
    const hour = [...byHour.entries()].sort((a, b) => b[1] - a[1])[0];
    if (day && hour) out.push(`They visit most on ${DAYS[day[0]]}s, around ${hourLabel(hour[0])}.`);
  }
  if (actions?.events.length) {
    const enquiries = actions.events.filter((e) => ENQUIRY_EVENTS.includes(String(e.eventName)));
    const total = sum(enquiries, "eventCount");
    if (total) {
      const top = enquiries[0];
      const by: Record<string, string> = { generate_lead: "the enquiry form", whatsapp_tap: "WhatsApp", phone_tap: "phone", email_tap: "email" };
      out.push(`${n0(total)} enquir${total === 1 ? "y was" : "ies were"} made, ${total === 1 ? "by" : "mostly by"} ${by[String(top.eventName)] ?? plainEvent(String(top.eventName))} (${share(num(top.eventCount), total)}%).`);
    } else out.push("No enquiries (forms, WhatsApp, phone or email taps) were recorded in this period.");
  }
  return out;
}

export default function AnalyticsApp({ canManage }: { canManage: boolean }) {
  const [days, setDays] = useState(28);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setReport(await api<Report>(`/api/admin/analytics?days=${days}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  const profile = useMemo(() => (report ? profileSentences(report) : []), [report]);
  const span = days === 365 ? "12 months" : `${days} days`;

  return (
    <div className="max-w-5xl pb-16">
      <PageHead
        title="Analytics"
        lead="Who visits the website, where they are, how they find it, what they look at and when. Use it to build a picture of your typical client."
        actions={
          <button type="button" className={SECONDARY} onClick={() => void load()} disabled={loading}>
            <PiArrowsClockwise size={15} aria-hidden="true" /> Refresh
          </button>
        }
      />

      <div className="mt-5 flex flex-wrap items-center gap-2" role="group" aria-label="Period">
        {PERIODS.map((p) => (
          <button key={p.days} type="button" aria-pressed={days === p.days} onClick={() => setDays(p.days)} className={`min-h-10 px-3 text-xs ${days === p.days ? "bg-[#2e7d6f] text-white" : "border border-white/15 text-white/60"}`}>
            Last {p.label}
          </button>
        ))}
        {report && report.days === days && (
          <span className="text-xs text-white/50">
            {gbDay(report.range.start)} to {gbDay(report.range.end)} · updates every 15 minutes
          </span>
        )}
      </div>

      {error && <Notice tone="error">{error}</Notice>}
      {!report ? (
        <p className="mt-6 text-sm text-white/50">{loading ? "Loading… the first load can take a few seconds." : ""}</p>
      ) : (
        <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={loading}>
          {/* Customer profile */}
          <Card title="Your typical visitor" help={HELP.profile}>
            {profile.length ? (
              <ul className="space-y-1.5 text-[15px] leading-relaxed text-white/85">
                {profile.map((s) => (
                  <li key={s} className="flex gap-2">
                    <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-[#4f9d8f]" aria-hidden />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-white/50">Not enough data to describe visitors yet. This fills in once Google Analytics has counted some visits.</p>
            )}
          </Card>

          {/* 1. Headline numbers */}
          <Failure result={report.overview} canManage={canManage} />
          {report.overview.data && <Headline overview={report.overview.data} days={report.days} />}

          {/* 2. Trend */}
          {report.overview.data && (
            <Card title={`Over time · ${report.overview.data.granularity === "week" ? "by week" : "by day"}`} help={HELP.trend}>
              <div className="grid gap-2 sm:grid-cols-3">
                {(["users", "sessions", "enquiries"] as const).map((k) => (
                  <TrendChart
                    key={k}
                    title={k === "users" ? "People" : k === "sessions" ? "Visits" : "Enquiries"}
                    points={report.overview.data!.trend.map((t) => ({ x: t.x, y: t[k] }))}
                    week={report.overview.data!.granularity === "week"}
                  />
                ))}
              </div>
              {report.overview.data.granularity === "week" && <p className="mt-2 text-xs text-white/50">Each point is one week, Monday to Sunday. The first and last weeks may be partial.</p>}
            </Card>
          )}

          {/* 3. Who they are */}
          <Section id="who" title="Who they are" lead="Where visitors are, the language their phone uses, the devices they use and whether they have been before.">
            <Failure result={report.who} canManage={canManage} />
            {report.who.data && (
              <>
                <div className="grid gap-x-5 lg:grid-cols-2">
                  <Breakdown title="Countries" help={HELP.country} head="Country" file={`countries-${span}`} rows={report.who.data.country} label={(r) => String(r.country)} cols={[{ key: "totalUsers", label: "People" }, { key: "sessions", label: "Visits" }, { key: "keyEvents", label: "Enquiries" }]} showShare />
                  <Breakdown title="Towns and cities" help={HELP.city} head="City" file={`cities-${span}`} rows={report.who.data.city} label={(r) => (
                    <>
                      {String(r.city)}
                      <span className="block text-xs text-white/45">{String(r.country)}</span>
                    </>
                  )} text={(r) => `${r.city}, ${r.country}`} cols={[{ key: "totalUsers", label: "People" }, { key: "sessions", label: "Visits" }, { key: "keyEvents", label: "Enquiries" }]} showShare />
                  <Breakdown title="Device" help={HELP.device} head="Device" file={`devices-${span}`} rows={report.who.data.device} label={(r) => plainDevice(String(r.deviceCategory))} cols={[{ key: "totalUsers", label: "People" }, { key: "keyEvents", label: "Enquiries" }, { key: "engagementRate", label: "Engaged", help: HELP.engaged, format: (r) => pct(num(r.engagementRate)) }]} showShare />
                  {report.tech.data && (
                    <Breakdown title="Phone make and model" help="The make and model of the phones and tablets people use, as Google reports them (for example Apple iPhone or Samsung Galaxy A54). Computers are not listed." head="Phone" file={`phones-${span}`} rows={report.tech.data.model.filter((r) => !notSet(String(r.mobileDeviceBranding)))} label={(r) => [r.mobileDeviceBranding, r.mobileDeviceMarketingName].map(String).filter((v) => v && !notSet(v) && v !== "(not set)").join(" ")} cols={[{ key: "totalUsers", label: "People" }, { key: "keyEvents", label: "Enquiries" }]} showShare empty="No phone details yet for this period." />
                  )}
                  <Breakdown title="New or returning" help={HELP.newReturning} head="Visitor" file={`new-returning-${span}`} rows={report.who.data.newReturning.filter((r) => !notSet(String(r.newVsReturning)))} label={(r) => RETURNING[String(r.newVsReturning)] ?? String(r.newVsReturning)} cols={[{ key: "totalUsers", label: "People" }, { key: "sessions", label: "Visits" }, { key: "keyEvents", label: "Enquiries" }]} showShare />
                  <Breakdown title="Phone or browser language" help={HELP.language} head="Language" file={`languages-${span}`} rows={report.who.data.language} label={(r) => String(r.language)} cols={[{ key: "totalUsers", label: "People" }, { key: "sessions", label: "Visits" }]} showShare />
                </div>
              </>
            )}
            <Failure result={report.tech} canManage={canManage} />
            {report.tech.data && (
              <>
                <div className="grid gap-x-5 lg:grid-cols-2">
                  <Breakdown title="Age" help={HELP.ageGender} head="Age" file={`age-${span}`} rows={report.tech.data.age.filter((r) => !notSet(String(r.userAgeBracket)))} label={(r) => (r.userAgeBracket === "unknown" ? "Not known" : String(r.userAgeBracket))} cols={[{ key: "totalUsers", label: "People" }, { key: "keyEvents", label: "Enquiries" }]} showShare empty="Google only shows age once enough visitors with Google Signals are counted. Check back when traffic grows." limit={10} />
                  <Breakdown title="Gender" help={HELP.ageGender} head="Gender" file={`gender-${span}`} rows={report.tech.data.gender.filter((r) => !notSet(String(r.userGender)))} label={(r) => GENDER[String(r.userGender)] ?? String(r.userGender)} cols={[{ key: "totalUsers", label: "People" }, { key: "keyEvents", label: "Enquiries" }]} showShare empty="Google only shows gender once enough visitors with Google Signals are counted. Check back when traffic grows." />
                </div>
                <details className="mt-5">
                  <summary className="min-h-10 cursor-pointer text-sm text-white/70">Phones, computers and browsers (technical details)</summary>
                  <div className="grid gap-x-5 lg:grid-cols-3">
                    <Breakdown title="System" help={HELP.os} head="System" file={`systems-${span}`} rows={report.tech.data.os} label={(r) => String(r.operatingSystem)} cols={[{ key: "totalUsers", label: "People" }]} showShare />
                    <Breakdown title="Browser" help={HELP.browser} head="Browser" file={`browsers-${span}`} rows={report.tech.data.browser} label={(r) => String(r.browser)} cols={[{ key: "totalUsers", label: "People" }]} showShare />
                    <Breakdown title="Screen size" help={HELP.screen} head="Screen" file={`screens-${span}`} rows={report.tech.data.screen} label={(r) => String(r.screenResolution)} cols={[{ key: "totalUsers", label: "People" }]} showShare />
                  </div>
                </details>
              </>
            )}
          </Section>

          {/* 4. How they find you */}
          <Section id="find" title="How they find you" lead="The route each visit took to reach the website, the websites that send people, and what people search on Google.">
            <Failure result={report.find} canManage={canManage} />
            {report.find.data && (
              <>
                <Breakdown title="Where visits come from" help={HELP.channels} head="Route" file={`channels-${span}`} rows={report.find.data.channels} label={(r) => <span title={String(r.sessionDefaultChannelGroup)}>{plainChannel(String(r.sessionDefaultChannelGroup))}</span>} text={(r) => plainChannel(String(r.sessionDefaultChannelGroup))} cols={[{ key: "sessions", label: "Visits", help: HELP.sessions }, { key: "totalUsers", label: "People" }, { key: "keyEvents", label: "Enquiries", help: HELP.enquiries }, { key: "engagementRate", label: "Engaged", help: HELP.engaged, format: (r) => pct(num(r.engagementRate)) }]} showShare limit={12} />
                <div className="grid gap-x-5 lg:grid-cols-2">
                  <Breakdown title="Exact source" help={HELP.sourceMedium} head="Source / how" file={`sources-${span}`} rows={report.find.data.sourceMedium} label={(r) => <span className="break-all">{String(r.sessionSourceMedium)}</span>} text={(r) => String(r.sessionSourceMedium)} cols={[{ key: "sessions", label: "Visits" }, { key: "keyEvents", label: "Enquiries" }]} />
                  <Breakdown title="Websites linking to us" help={HELP.referrers} head="Website" file={`referrers-${span}`} rows={report.find.data.referrers} label={(r) => <span className="break-all">{String(r.sessionSource)}</span>} text={(r) => String(r.sessionSource)} cols={[{ key: "sessions", label: "Visits" }, { key: "keyEvents", label: "Enquiries" }]} empty="No visits from links on other websites in this period." />
                </div>
                <Breakdown title="Campaigns" help={HELP.campaigns} head="Campaign" file={`campaigns-${span}`} rows={report.find.data.campaigns} label={(r) => String(r.sessionCampaignName)} cols={[{ key: "sessions", label: "Visits" }, { key: "totalUsers", label: "People" }, { key: "keyEvents", label: "Enquiries" }]} empty="No visits from tagged campaign links in this period." />
              </>
            )}
            <div className="grid gap-x-5 lg:grid-cols-2">
              <SearchTable title="What people searched on Google" help={HELP.queries} result={report.queries} head="Search" file={`google-searches-${span}`} canManage={canManage} />
              <SearchTable title="Pages shown on Google" help={HELP.scPages} result={report.pages} head="Page" file={`google-pages-${span}`} canManage={canManage} url />
            </div>
            <AiReferrals />
            <p className="mt-1 text-xs text-white/45">AI assistant visits always cover the last 28 days.</p>
          </Section>

          {/* 5. What they look at */}
          <Section id="look" title="What they look at" lead="The most viewed pages and listings, the first page people see, and the kinds of property that draw the most interest.">
            <Failure result={report.look} canManage={canManage} />
            {report.look.data && <LookSection look={report.look.data} span={span} />}
          </Section>

          {/* 6. What they do */}
          <Section id="do" title="What they do" lead="Enquiries and the other things people do on the website, and which routes and devices lead to enquiries.">
            <Failure result={report.actions} canManage={canManage} />
            {report.actions.data && (
              <>
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {ENQUIRY_EVENTS.map((e) => (
                    <Stat key={e} label={plainEvent(e)} value={n0(num(report.actions.data!.events.find((r) => r.eventName === e)?.eventCount))} />
                  ))}
                </div>
                <div className="grid gap-x-5 lg:grid-cols-2">
                  <EnquiryMix title="Enquiries by route" rows={report.actions.data.byChannel} dim="sessionDefaultChannelGroup" plain={plainChannel} file={`enquiries-by-route-${span}`} />
                  <EnquiryMix title="Enquiries by device" rows={report.actions.data.byDevice} dim="deviceCategory" plain={plainDevice} file={`enquiries-by-device-${span}`} />
                </div>
                <Breakdown title="Everything people did" help={HELP.events} head="Action" file={`events-${span}`} rows={report.actions.data.events} label={(r) => <span title={String(r.eventName)}>{plainEvent(String(r.eventName))}</span>} text={(r) => `${plainEvent(String(r.eventName))} (${r.eventName})`} cols={[{ key: "eventCount", label: "Times" }, { key: "totalUsers", label: "People" }]} limit={12} />
              </>
            )}
          </Section>

          {/* 7. When they visit */}
          <Section id="when" title="When they visit" lead="The days and hours people are on the website. Handy for timing social posts, ads and replies.">
            {report.overview.data && (
              <Card title="Visits by day and hour" help={HELP.when}>
                <Heatmap cells={report.overview.data.when} />
              </Card>
            )}
          </Section>
        </div>
      )}
    </div>
  );
}

function Headline({ overview, days }: { overview: Overview; days: number }) {
  const t = overview.totals.current;
  const p = overview.totals.previous ?? undefined;
  if (!t) return <Notice>Google Analytics has no visits for this period yet. Numbers appear within a day of the first visits.</Notice>;
  const engagementRate = t.sessions ? t.engagedSessions / t.sessions : 0;
  const prevEngagement = p && p.sessions ? p.engagedSessions / p.sessions : p ? 0 : undefined;
  const avgTime = t.activeUsers ? t.userEngagementDuration / t.activeUsers : 0;
  const prevTime = p ? (p.activeUsers ? p.userEngagementDuration / p.activeUsers : 0) : undefined;
  const tiles: { label: string; value: string; help: string; now: number; before?: number }[] = [
    { label: "People", value: n0(t.totalUsers), help: HELP.users, now: t.totalUsers, before: p?.totalUsers },
    { label: "New visitors", value: n0(t.newUsers), help: HELP.newUsers, now: t.newUsers, before: p?.newUsers },
    { label: "Visits", value: n0(t.sessions), help: HELP.sessions, now: t.sessions, before: p?.sessions },
    { label: "Engaged visits", value: `${n0(t.engagedSessions)} · ${pct(engagementRate)}`, help: HELP.engaged, now: engagementRate, before: prevEngagement },
    { label: "Time per person", value: duration(avgTime), help: HELP.time, now: avgTime, before: prevTime },
    { label: "Pages viewed", value: n0(t.screenPageViews), help: HELP.views, now: t.screenPageViews, before: p?.screenPageViews },
    { label: "Enquiries", value: n0(t.keyEvents), help: HELP.enquiries, now: t.keyEvents, before: p?.keyEvents },
    { label: "Enquiry rate", value: pct(t.sessionKeyEventRate), help: HELP.enquiryRate, now: t.sessionKeyEventRate, before: p?.sessionKeyEventRate },
  ];
  return (
    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {tiles.map((tile) => (
        <Stat key={tile.label} label={tile.label} value={tile.value} help={tile.help} hint={<Delta now={tile.now} before={tile.before} days={days} />} />
      ))}
    </div>
  );
}

function LookSection({ look, span }: { look: NonNullable<Report["look"]["data"]>; span: string }) {
  const totalLanding = sum(look.landing, "sessions");
  const quickExits = look.landing
    .filter((r) => num(r.sessions) >= Math.max(5, totalLanding * 0.02) && num(r.engagementRate) < 0.5)
    .sort((a, b) => num(a.engagementRate) - num(b.engagementRate))
    .slice(0, 15);
  const path = (p: unknown) => <span className="break-all">{String(p) || "/"}</span>;
  return (
    <>
      <Breakdown
        title="Most viewed pages"
        help={HELP.pages}
        head="Page"
        file={`pages-${span}`}
        rows={look.pages}
        label={(r) => (
          <>
            <span className="line-clamp-2">{notSet(String(r.pageTitle)) ? String(r.pagePath) : String(r.pageTitle)}</span>
            <span className="block break-all text-xs text-white/45">{String(r.pagePath)}</span>
          </>
        )}
        text={(r) => `${r.pageTitle} (${r.pagePath})`}
        cols={[
          { key: "screenPageViews", label: "Views", help: HELP.views },
          { key: "totalUsers", label: "People" },
          { key: "time", label: "Time on page", value: (r) => (num(r.screenPageViews) ? num(r.userEngagementDuration) / num(r.screenPageViews) : 0), format: (r) => duration(num(r.screenPageViews) ? num(r.userEngagementDuration) / num(r.screenPageViews) : 0) },
          { key: "keyEvents", label: "Enquiries" },
        ]}
        limit={10}
      />
      <Breakdown
        title="Listings people look at"
        help={HELP.listings}
        head="Listing"
        file={`listings-${span}`}
        rows={look.listings}
        label={(r) => (
          <>
            <span className="line-clamp-2">{String(r.title)}</span>
            <span className="block text-xs text-white/45">{[r.area, r.beds !== "" ? (Number(r.beds) === 0 ? "Studio" : `${r.beds} bed`) : "", r.kind, r.price].filter(Boolean).join(" · ") || String(r.pagePath)}</span>
          </>
        )}
        text={(r) => `${r.title} (${r.slug})`}
        cols={[
          { key: "screenPageViews", label: "Views" },
          { key: "totalUsers", label: "People" },
          { key: "time", label: "Time on page", value: (r) => (num(r.screenPageViews) ? num(r.userEngagementDuration) / num(r.screenPageViews) : 0), format: (r) => duration(num(r.screenPageViews) ? num(r.userEngagementDuration) / num(r.screenPageViews) : 0) },
          { key: "keyEvents", label: "Enquiries" },
        ]}
        empty="No listing pages were viewed in this period."
        limit={10}
      />
      <div className="grid gap-x-5 lg:grid-cols-3">
        <Breakdown title="Interest by area" help={HELP.interest} head="Area" file={`interest-area-${span}`} rows={look.areas} label={(r) => String(r.name)} cols={[{ key: "views", label: "Views" }, { key: "enquiries", label: "Enq." }]} showShare empty="No listing views yet." />
        <Breakdown title="Interest by size" help={HELP.interest} head="Bedrooms" file={`interest-bedrooms-${span}`} rows={look.beds} label={(r) => String(r.name)} cols={[{ key: "views", label: "Views" }, { key: "enquiries", label: "Enq." }]} showShare empty="No listing views yet." />
        <Breakdown title="Interest by type" help={HELP.interest} head="Type" file={`interest-type-${span}`} rows={look.kinds} label={(r) => String(r.name)} cols={[{ key: "views", label: "Views" }, { key: "enquiries", label: "Enq." }]} showShare empty="No listing views yet." />
      </div>
      <div className="grid gap-x-5 lg:grid-cols-2">
        <Breakdown
          title="First page people see"
          help={HELP.landing}
          head="Page"
          file={`landing-pages-${span}`}
          rows={look.landing}
          label={(r) => path(r.landingPage)}
          text={(r) => String(r.landingPage)}
          cols={[
            { key: "sessions", label: "Visits" },
            { key: "keyEvents", label: "Enquiries" },
            { key: "engagementRate", label: "Engaged", help: HELP.engaged, format: (r) => pct(num(r.engagementRate)) },
          ]}
        />
        <Breakdown
          title="Pages people leave quickly"
          help={HELP.leaveQuickly}
          head="Page"
          file={`quick-exits-${span}`}
          rows={quickExits}
          label={(r) => path(r.landingPage)}
          text={(r) => String(r.landingPage)}
          cols={[
            { key: "left", label: "Left quickly", value: (r) => 1 - num(r.engagementRate), format: (r) => pct(1 - num(r.engagementRate)) },
            { key: "sessions", label: "Visits" },
          ]}
          empty="No page stands out: most visitors stay and look around."
        />
      </div>
      <Breakdown title="Searched on the website" help={HELP.searchTerms} head="Words" file={`site-searches-${span}`} rows={look.searchTerms} label={(r) => String(r.searchTerm)} cols={[{ key: "eventCount", label: "Times" }, { key: "totalUsers", label: "People" }]} empty="No searches on the website were recorded. Google only sees these when a search puts the words in the page address." />
    </>
  );
}

function SearchTable({ title, help, result, head, file, url, canManage }: { title: string; help: string; result: Result<Perf>; head: string; file: string; url?: boolean; canManage: boolean }) {
  if (result.error)
    return (
      <Card title={title} help={help}>
        <Failure result={result} canManage={canManage} />
      </Card>
    );
  const rows: Named[] = (result.data?.rows ?? []).map((r) => ({ key: url ? r.keys[0].replace(/^https?:\/\/[^/]+/, "") || "/" : r.keys[0], clicks: r.clicks, impressions: r.impressions, position: r.position }));
  return (
    <Breakdown
      title={title}
      help={help}
      head={head}
      file={file}
      rows={rows}
      label={(r) => <span className="break-all">{String(r.key)}</span>}
      text={(r) => String(r.key)}
      cols={[
        { key: "clicks", label: "Clicks", help: HELP.clicks },
        { key: "impressions", label: "Shown", help: HELP.shown },
        { key: "position", label: "Position", help: HELP.position, format: (r) => num(r.position).toFixed(1) },
      ]}
      limit={10}
    />
  );
}
