import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

/**
 * Search and AI crawlers we explicitly welcome.
 *
 * These are the agents behind Google, Bing (which also feeds Copilot and ChatGPT search), ChatGPT, Claude, Perplexity,
 * Gemini, Apple Intelligence, DuckDuckGo and Mistral. A crawler obeys only the most specific group that names it, so
 * each named group repeats the same disallows as "*"; naming a bot with a bare allow would open /studio and /api to it.
 */
const NAMED_BOTS = [
  "Googlebot",
  "Bingbot",
  "OAI-SearchBot", // ChatGPT search index
  "ChatGPT-User", // ChatGPT fetching a page for a user
  "GPTBot", // OpenAI training
  "Claude-SearchBot", // Claude search index
  "Claude-User", // Claude fetching a page for a user
  "ClaudeBot", // Anthropic training
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended", // Gemini / AI Overviews
  "Applebot",
  "Applebot-Extended", // Apple Intelligence
  "DuckAssistBot",
  "meta-externalagent",
  "MistralAI-User",
  "Amazonbot",
  "CCBot", // Common Crawl, which feeds many models
  "cohere-ai",
];

export default function robots(): MetadataRoute.Robots {
  // The Studio and API routes carry no public value and would waste crawl budget.
  const disallow = ["/studio", "/studio/", "/api/"];

  return {
    rules: [
      { userAgent: "*", allow: "/", disallow },
      ...NAMED_BOTS.map((userAgent) => ({ userAgent, allow: "/", disallow })),
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
