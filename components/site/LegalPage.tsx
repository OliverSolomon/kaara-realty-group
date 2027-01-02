import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

export type LegalSection = { id: string; heading: string; body: React.ReactNode };

/** Shared layout for the privacy policy and the terms: a short header, a contents list and plain sections. */
export default function LegalPage({
  settings,
  eyebrow,
  title,
  intro,
  updated,
  sections,
}: {
  /** The same settings object every public page passes to the navbar and footer. */
  settings: React.ComponentProps<typeof Navbar>["settings"] & React.ComponentProps<typeof Footer>["settings"];
  eyebrow: string;
  title: string;
  intro: React.ReactNode;
  updated: string;
  sections: LegalSection[];
}) {
  return (
    <>
      <Navbar settings={settings} />

      <main className="bg-[#100b28] pt-[72px] text-[#efebe3]">
        <section className="mx-auto max-w-[1500px] px-5 pb-12 pt-16 lg:px-10 lg:pb-16 lg:pt-24">
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-[#4f9d8f]">{eyebrow}</p>
          <h1 className="mt-6 max-w-[20ch] font-serif text-4xl leading-[1.08] md:text-5xl lg:text-6xl">{title}</h1>
          <div className="mt-6 max-w-[62ch] text-base leading-relaxed text-white/70">{intro}</div>
          <p className="mt-6 text-sm text-white/50">Last updated {updated}</p>
        </section>

        <div className="mx-auto grid max-w-[1500px] gap-12 border-t border-white/10 px-5 py-14 lg:grid-cols-12 lg:px-10 lg:py-20">
          <nav aria-label="On this page" className="lg:col-span-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/45">On this page</p>
            <ol className="mt-4 space-y-2.5 text-sm">
              {sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`} className="text-white/65 transition-colors duration-200 hover:text-[#4f9d8f]">
                    {section.heading}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <article className="legal-copy max-w-[68ch] space-y-12 lg:col-span-8 lg:col-start-5">
            {sections.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-28">
                <h2 className="font-serif text-2xl leading-snug md:text-3xl">{section.heading}</h2>
                <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-white/75 [&_a]:text-[#7fd0c1] [&_a]:underline [&_a]:underline-offset-4 [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-[#efebe3] [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
                  {section.body}
                </div>
              </section>
            ))}
            <p className="border-t border-white/10 pt-8 text-sm text-white/55">
              See also the <Link href="/privacy" className="text-[#7fd0c1] underline underline-offset-4">privacy policy</Link> and the{" "}
              <Link href="/terms" className="text-[#7fd0c1] underline underline-offset-4">terms of use</Link>.
            </p>
          </article>
        </div>
      </main>

      <Footer settings={settings} />
    </>
  );
}
