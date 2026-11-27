import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export interface LinkPreview {
  url: string;
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
  icon?: string;
  type?: string;
  video?: string;
}

function privateAddress(address: string): boolean {
  if (isIP(address) === 6) {
    const lower = address.toLowerCase();
    if (lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80")) return true;
    const mapped = lower.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mapped ? privateAddress(mapped[1]) : false;
  }
  const [a, b] = address.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/** Only public http(s) hosts. Blocks localhost, private ranges and metadata endpoints. */
async function assertPublic(url: URL) {
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only web links can be previewed.");
  if (url.username || url.password) throw new Error("Links with passwords cannot be previewed.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("That address is private.");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addresses.length || addresses.some((item) => privateAddress(item.address))) throw new Error("That address is private.");
}

const decode = (text: string) =>
  text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, " ")
    .trim();

function meta(html: string, keys: string[]) {
  for (const key of keys) {
    const pattern = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${key.replace(/[:.]/g, "\\$&")}["'][^>]*>`, "i");
    const tag = html.match(pattern)?.[0];
    const content = tag?.match(/content=["']([^"']*)["']/i)?.[1] ?? tag?.match(/content=([^\s>]+)/i)?.[1];
    if (content) return decode(content);
  }
  return undefined;
}

const absolute = (value: string | undefined, base: URL) => {
  if (!value) return undefined;
  try {
    const url = new URL(value, base);
    return ["http:", "https:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
};

/** Reads a page's Open Graph and Twitter tags, the way WhatsApp and opengraph.xyz do. */
export async function linkPreview(raw: string): Promise<LinkPreview> {
  let url = new URL(raw.trim());
  for (let hop = 0; hop < 4; hop += 1) {
    await assertPublic(url);
    const response = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(7000),
      headers: {
        // Many sites only serve tags to link-preview crawlers.
        "user-agent": "Mozilla/5.0 (compatible; KaaraLinkPreview/1.0; +https://kaararealtygroup.com) facebookexternalhit/1.1",
        accept: "text/html,application/xhtml+xml",
        "accept-language": "en",
      },
    });
    if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
      url = new URL(response.headers.get("location")!, url);
      continue;
    }
    const type = response.headers.get("content-type") || "";
    if (type.startsWith("image/")) return { url: url.href, image: url.href, title: url.pathname.split("/").pop() || url.hostname, siteName: url.hostname };
    if (!type.includes("html")) return { url: url.href, title: url.pathname.split("/").pop() || url.hostname, siteName: url.hostname, type };
    // Tags live in <head>; 512 KB is plenty and stops huge pages.
    const reader = response.body?.getReader();
    let html = "";
    const decoder = new TextDecoder();
    while (reader && html.length < 512_000) {
      const { done, value } = await reader.read();
      if (done) break;
      html += decoder.decode(value, { stream: true });
      if (/<\/head>/i.test(html)) break;
    }
    reader?.cancel().catch(() => undefined);
    const title = meta(html, ["og:title", "twitter:title"]) ?? (html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ? decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)![1]) : undefined);
    const iconHref = html.match(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]*>/i)?.[0]?.match(/href=["']([^"']+)["']/i)?.[1];
    return {
      url: absolute(meta(html, ["og:url"]), url) ?? url.href,
      title: title?.slice(0, 300),
      description: meta(html, ["og:description", "twitter:description", "description"])?.slice(0, 600),
      image: absolute(meta(html, ["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"]), url),
      siteName: meta(html, ["og:site_name", "application-name"]) ?? url.hostname.replace(/^www\./, ""),
      icon: absolute(iconHref ?? "/favicon.ico", url),
      type: meta(html, ["og:type"]),
      video: absolute(meta(html, ["og:video:secure_url", "og:video", "og:video:url"]), url),
    };
  }
  throw new Error("That link redirects too many times.");
}
