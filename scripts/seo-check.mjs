// Runs the daily crawl health check (lib/seoHealth.ts) against any site from the terminal:
//   npm run seo:check -- https://kaararealtygroup.com
// Exits 1 when it finds a problem, so it can gate a deploy.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const base = process.argv[2] || process.env.NEXT_PUBLIC_SITE_URL || "https://kaararealtygroup.com";

const bundled = await build({
  entryPoints: [join(root, "lib/seoHealth.ts")],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  logLevel: "error",
});
const { runSeoHealth, summariseFindings } = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
);

const report = await runSeoHealth(base);
console.log(`Crawl check of ${report.base} at ${report.checkedAt}`);
console.log(`  sitemap.xml  ${report.sitemap.status ?? "failed"}  ${report.sitemap.urls} URLs, ${report.sitemap.listings} listings`);
console.log(`  robots.txt   ${report.robots.status ?? "failed"}`);
console.log(`  pages        ${report.pages.filter((p) => p.ok).length}/${report.pages.length} healthy`);
if (process.argv.includes("--json")) console.log(JSON.stringify(report, null, 2));
if (report.ok) {
  // Warnings (for example a missing structured-data field) do not stop pages being found, so they do not fail the run.
  console.log(report.findings.length ? `\nNothing stops pages being found. ${report.findings.length} warning(s):\n${summariseFindings(report, 100)}` : "\nNo problems found.");
} else {
  console.log(`\n${report.findings.length} problem(s):\n${summariseFindings(report, 100)}`);
  process.exitCode = 1;
}
