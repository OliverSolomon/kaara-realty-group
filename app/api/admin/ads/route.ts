import { adminFromRequest, audit, type StaffMember } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import { adDraftFromListing, adDraftFromPost, areaOf, kindLabel } from "@/lib/google/adFromListing";
import {
  accountInfo,
  addKeywords,
  addNegatives,
  checkAdCopy,
  createAd,
  createSearchCampaign,
  dailyTotals,
  listAdGroups,
  listAds,
  listCampaigns,
  listKeywords,
  listNegatives,
  listSearchTerms,
  removeAd,
  removeKeyword,
  removeNegative,
  setAdGroupStatus,
  setAdStatus,
  setCampaignStatus,
  setCpcBid,
  setDailyBudget,
  setKeywordStatus,
  type AdCopy,
  type Status,
} from "@/lib/google/ads";
import { GoogleApiError, GoogleNotConnected } from "@/lib/google/auth";
import { adListing, adListings, adPost, adPosts } from "@/lib/google/listings";
import { getGoogleSettings, toStatus } from "@/lib/google/settings";

export const maxDuration = 60;

async function safe<T>(run: () => Promise<T>): Promise<{ data?: T; error?: string; notConnected?: boolean; details?: unknown }> {
  try {
    return { data: await run() };
  } catch (error) {
    if (error instanceof GoogleNotConnected) return { error: error.message, notConnected: true };
    if (error instanceof GoogleApiError) return { error: error.message, details: error.details };
    if (error instanceof Error) return { error: error.message };
    return { error: "Something went wrong talking to Google Ads." };
  }
}

/** Google Ads in the workspace: results, and every change the page offers. */
export async function GET(request: Request) {
  const staff = await adminFromRequest(request, "ads");
  if (!staff) return Response.json({ error: "You do not have access to Google Ads." }, { status: 403 });
  const url = new URL(request.url);
  const view = url.searchParams.get("view") ?? "overview";
  const range = url.searchParams.get("range") ?? "LAST_30_DAYS";
  const status = toStatus(await getGoogleSettings());
  const permissions = { edit: can(staff, "ads:edit"), manage: can(staff, "ads:manage") };

  if (view === "overview") {
    const [account, campaigns, daily] = await Promise.all([safe(accountInfo), safe(() => listCampaigns(range)), safe(() => dailyTotals(range))]);
    return Response.json({ status, permissions, account, campaigns, daily });
  }
  if (view === "campaign") {
    const id = url.searchParams.get("id") ?? "";
    if (!/^\d+$/.test(id)) return Response.json({ error: "Which campaign?" }, { status: 400 });
    const [adGroups, ads, keywords, searchTerms, negatives] = await Promise.all([
      safe(() => listAdGroups(id, range)),
      safe(() => listAds(id, range)),
      safe(() => listKeywords(id, range)),
      safe(() => listSearchTerms(id, range)),
      safe(() => listNegatives(id)),
    ]);
    return Response.json({ permissions, adGroups, ads, keywords, searchTerms, negatives });
  }
  if (view === "listings") {
    const [properties, posts] = await Promise.all([adListings(), adPosts().catch(() => [])]);
    const listings = properties.map((p) => ({ id: p.id, slug: p.slug, title: p.title?.trim() || p.slug, area: areaOf(p), kind: kindLabel(p) }));
    return Response.json({ listings, posts: posts.map((p) => ({ id: p.id, slug: p.slug, title: p.title?.trim() || p.slug })) });
  }
  if (view === "draft" && url.searchParams.get("post")) {
    const post = await adPost(url.searchParams.get("post") ?? "");
    if (!post) return Response.json({ error: "That article was not found." }, { status: 404 });
    return Response.json({ draft: adDraftFromPost(post) });
  }
  if (view === "draft") {
    const listing = await adListing(url.searchParams.get("listing") ?? "");
    if (!listing) return Response.json({ error: "That listing was not found." }, { status: 404 });
    return Response.json({ draft: adDraftFromListing(listing) });
  }
  return Response.json({ error: "Unknown view." }, { status: 400 });
}

type Body = {
  action?: string;
  resourceName?: string;
  status?: string;
  amount?: number;
  adGroupId?: string;
  campaignId?: string;
  keywords?: { text: string; matchType?: string }[];
  ad?: AdCopy;
  campaign?: Parameters<typeof createSearchCampaign>[0];
  listing?: string;
};

/** What each action needs: Edit for changes that can't spend money on their own, Manage for the rest. */
function levelFor(body: Body): "edit" | "manage" {
  switch (body.action) {
    case "addKeywords":
    case "addNegatives":
    case "removeNegative":
    case "setKeywordStatus":
    case "removeKeyword":
    case "checkAd":
      return "edit";
    case "createAd":
      return body.status === "ENABLED" ? "manage" : "edit";
    case "createCampaign":
      return body.campaign?.status === "ENABLED" ? "manage" : "edit";
    default:
      return "manage";
  }
}

const isResource = (value: unknown, kind: string): value is string => typeof value === "string" && new RegExp(`^customers/\\d+/${kind}/[\\d~]+$`).test(value);

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Body;
  const need = levelFor(body);
  const staff = (await adminFromRequest(request, need === "manage" ? "ads:manage" : "ads:edit")) as StaffMember | null;
  if (!staff) return Response.json({ error: need === "manage" ? "This needs Manage on Google Ads: it can start or change spending." : "This needs Edit on Google Ads." }, { status: 403 });

  const run = async (label: string, target: string | null, work: () => Promise<unknown>) => {
    const result = await safe(work);
    if (!result.error) await audit(staff.email, `ads.${label}`, target, { action: body.action, status: body.status, amount: body.amount, keywords: body.keywords?.length });
    return Response.json(result, { status: result.error ? 400 : 200 });
  };
  const status = (body.status === "ENABLED" ? "ENABLED" : "PAUSED") as Status;

  switch (body.action) {
    case "setCampaignStatus":
      if (!isResource(body.resourceName, "campaigns")) break;
      return run("campaign.status", body.resourceName, () => setCampaignStatus(body.resourceName!, status));
    case "setAdGroupStatus":
      if (!isResource(body.resourceName, "adGroups")) break;
      return run("adgroup.status", body.resourceName, () => setAdGroupStatus(body.resourceName!, status));
    case "setAdStatus":
      if (!isResource(body.resourceName, "adGroupAds")) break;
      return run("ad.status", body.resourceName, () => setAdStatus(body.resourceName!, status));
    case "removeAd":
      if (!isResource(body.resourceName, "adGroupAds")) break;
      return run("ad.remove", body.resourceName, () => removeAd(body.resourceName!));
    case "setKeywordStatus":
      if (!isResource(body.resourceName, "adGroupCriteria")) break;
      return run("keyword.status", body.resourceName, () => setKeywordStatus(body.resourceName!, status));
    case "removeKeyword":
      if (!isResource(body.resourceName, "adGroupCriteria")) break;
      return run("keyword.remove", body.resourceName, () => removeKeyword(body.resourceName!));
    case "removeNegative":
      if (!isResource(body.resourceName, "campaignCriteria")) break;
      return run("negative.remove", body.resourceName, () => removeNegative(body.resourceName!));
    case "setBudget":
      if (!isResource(body.resourceName, "campaignBudgets") || !(Number(body.amount) > 0)) break;
      return run("budget", body.resourceName, () => setDailyBudget(body.resourceName!, Number(body.amount)));
    case "setCpcBid":
      if (!isResource(body.resourceName, "adGroups") || !(Number(body.amount) > 0)) break;
      return run("bid", body.resourceName, () => setCpcBid(body.resourceName!, Number(body.amount)));
    case "addKeywords":
      if (!/^\d+$/.test(body.adGroupId ?? "") || !body.keywords?.length) break;
      return run("keywords.add", body.adGroupId!, () => addKeywords(body.adGroupId!, body.keywords!));
    case "addNegatives":
      if (!/^\d+$/.test(body.campaignId ?? "") || !body.keywords?.length) break;
      return run("negatives.add", body.campaignId!, () => addNegatives(body.campaignId!, body.keywords!));
    case "checkAd":
      if (!body.ad) break;
      return Response.json({ data: checkAdCopy(body.ad) });
    case "createAd":
      if (!/^\d+$/.test(body.adGroupId ?? "") || !body.ad) break;
      return run("ad.create", body.adGroupId!, () => createAd(body.adGroupId!, body.ad!, status));
    case "createCampaign":
      if (!body.campaign) break;
      return run("campaign.create", body.campaign.name, () => createSearchCampaign({ ...body.campaign!, status: body.campaign!.status === "ENABLED" ? "ENABLED" : "PAUSED" }));
  }
  return Response.json({ error: "That change is missing something or is not recognised." }, { status: 400 });
}
