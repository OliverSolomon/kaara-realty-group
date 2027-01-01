import { buildLlmsTxt, llmsResponse } from "@/lib/llmsTxt";

/** /llms-full.txt: /llms.txt plus each listing's in-depth description and each article's text. */
export const revalidate = 3600;

export async function GET() {
  return llmsResponse(await buildLlmsTxt({ full: true }));
}
