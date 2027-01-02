import type { Metadata } from "next";
import Link from "next/link";
import { sanityFetch } from "@/sanity/lib/live";
import { SITE_SETTINGS_QUERY } from "@/sanity/lib/queries";
import LegalPage, { type LegalSection } from "@/components/site/LegalPage";
import { DEFAULT_CONTACT } from "@/lib/site";
import { resolveMeta } from "@/lib/seo";

/** Change this whenever the terms' substance changes. */
const TERMS_UPDATED = "2 January 2027";

export const metadata: Metadata = resolveMeta({
  title: "Terms of use | Kaara & Co Realty Group",
  description: "The short terms for using the Kaara & Co Realty Group website: listing information, pricing, advice and the law that applies.",
  path: "/terms",
});

export default async function TermsPage() {
  const { data: settings } = await sanityFetch({ query: SITE_SETTINGS_QUERY });
  const contact = settings?.contact;
  const email = contact?.email || DEFAULT_CONTACT.email;
  const company = contact?.registrationName || settings?.general?.siteName || "Kaara & Co Realty Group";

  const sections: LegalSection[] = [
    {
      id: "about",
      heading: "About these terms",
      body: (
        <p>
          This website is run by {company}, a real-estate agency in Nairobi, Kenya. By using it you agree to these terms. If you do not agree,
          please do not use the site.
        </p>
      ),
    },
    {
      id: "listings",
      heading: "Listings and prices",
      body: (
        <>
          <p>
            Listing details come from developers, owners and our own team, and we check them as carefully as we can. Prices, availability, floor
            areas, payment plans and completion dates can still change or contain mistakes, and photographs may show a show unit or an artist&rsquo;s
            impression.
          </p>
          <p>
            Nothing on the site is an offer or a contract. Please confirm every detail in writing, and have an advocate review any agreement,
            before you pay a deposit or commit funds. Prices shown in other currencies are converted for guidance only.
          </p>
        </>
      ),
    },
    {
      id: "advice",
      heading: "Articles and market notes",
      body: (
        <p>
          Our market insights and newsletters are general information, not financial, legal or tax advice for your situation. Speak to a qualified
          adviser before you act on them.
        </p>
      ),
    },
    {
      id: "use",
      heading: "Using the site",
      body: (
        <>
          <p>
            Please use the site lawfully and do not send false enquiries, try to break into it, or copy listings or content in bulk. The text,
            photographs, logos and design belong to Kaara or to the people who license them to us, and may not be reused without permission. You
            are welcome to share links to listings and articles.
          </p>
          <p>Links to other websites, such as WhatsApp, Google Maps or a developer&rsquo;s site, are provided for convenience; we are not responsible for them.</p>
        </>
      ),
    },
    {
      id: "liability",
      heading: "Our responsibility",
      body: (
        <p>
          We do our best to keep the site accurate and available, but we cannot promise it will always be either. As far as Kenyan law allows, we are
          not liable for losses that come from relying on the site without confirming the details with us. Nothing in these terms limits any right
          you have under Kenyan consumer law.
        </p>
      ),
    },
    {
      id: "privacy",
      heading: "Your personal data",
      body: (
        <p>
          How we handle the details you send us is explained in the <Link href="/privacy">privacy policy</Link>.
        </p>
      ),
    },
    {
      id: "law",
      heading: "Law and contact",
      body: (
        <>
          <p>These terms are governed by the laws of Kenya, and the Kenyan courts deal with any dispute. We may update them, and the date at the top shows when.</p>
          <p>
            Questions go to <a href={`mailto:${email}`}>{email}</a>.
          </p>
        </>
      ),
    },
  ];

  return (
    <LegalPage
      settings={settings}
      eyebrow="Terms"
      title="Terms of use."
      intro={<p>The short version: listing details are a guide, confirm everything in writing before you pay, and Kenyan law applies.</p>}
      updated={TERMS_UPDATED}
      sections={sections}
    />
  );
}
