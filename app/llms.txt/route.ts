import { buildLlmsTxt, llmsResponse } from "@/lib/llmsTxt";

/** /llms.txt (llmstxt.org): who Kaara is, how to reach them, key pages, every listing and the latest insights. */
export const revalidate = 3600;

export async function GET() {
  return llmsResponse(await buildLlmsTxt({ full: false }));
}
