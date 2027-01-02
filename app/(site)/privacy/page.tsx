import type { Metadata } from "next";
import Link from "next/link";
import { sanityFetch } from "@/sanity/lib/live";
import { SITE_SETTINGS_QUERY } from "@/sanity/lib/queries";
import LegalPage, { type LegalSection } from "@/components/site/LegalPage";
import { DEFAULT_CONTACT, GTM_CONTAINER_ID } from "@/lib/site";
import { resolveMeta } from "@/lib/seo";

/** Change this whenever the policy's substance changes. */
const PRIVACY_UPDATED = "2 January 2027";

export const metadata: Metadata = resolveMeta({
  title: "Privacy policy | Kaara & Co Realty Group",
  description:
    "How Kaara & Co Realty Group collects, uses and protects your personal data when you enquire, sign up for market notes or contact us, and your rights under Kenya's Data Protection Act 2019.",
  path: "/privacy",
});

export default async function PrivacyPage() {
  const { data: settings } = await sanityFetch({ query: SITE_SETTINGS_QUERY });
  const contact = settings?.contact;
  const email = contact?.email || DEFAULT_CONTACT.email;
  const company = contact?.registrationName || settings?.general?.siteName || "Kaara & Co Realty Group";
  const mail = <a href={`mailto:${email}`}>{email}</a>;

  const sections: LegalSection[] = [
    {
      id: "who-we-are",
      heading: "Who we are",
      body: (
        <>
          <p>
            {company} (&ldquo;Kaara&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) is a real-estate agency based in Nairobi, Kenya. We help people buy, sell and
            rent property, including short stays. We are the data controller for the personal data described here, which means we decide how and why
            it is used.
          </p>
          <p>Questions about this policy or your data go to {mail}{contact?.address ? `, or by post to ${contact.address}` : ""}.</p>
        </>
      ),
    },
    {
      id: "what-we-collect",
      heading: "What we collect and why",
      body: (
        <>
          <p>
            <strong>Enquiry forms.</strong> When you ask about a listing, book a viewing, request a short stay or a payment plan, or send a form on
            this site, we collect what you type: usually your name, email address, phone number and message, plus the listing or page you asked
            from. We use it to reply, arrange viewings and follow up on your enquiry. The legal basis is your request (taking steps before a
            possible contract) and our legitimate interest in answering it.
          </p>
          <p>
            <strong>Market notes (newsletter).</strong> If you sign up, we keep your email address to send our occasional market notes. The basis is
            your consent, which you can withdraw at any time by replying &ldquo;unsubscribe&rdquo; or writing to {mail}.
          </p>
          <p>
            <strong>WhatsApp, phone and email taps.</strong> When you tap a WhatsApp, phone or email link, we note that the tap happened, where on
            the site it was and which listing it was for, so we know which pages bring enquiries. A WhatsApp message opens with a short reference
            code (such as KR-AB12CD) so the advisor can see which listing you mean. We do not learn your number from a tap; we only see it if you go
            on to message or call us. Conversations on WhatsApp are also handled by WhatsApp (Meta) under its own terms.
          </p>
          <p>
            <strong>How you found us.</strong> Your browser remembers the first page you landed on, the site that sent you and any campaign tags in
            the link. This stays on your device and is only sent to us with an enquiry, so we can see which adverts and pages work.
          </p>
          <p>
            <strong>Basic security data.</strong> To stop spam, our servers look at your IP address when you send a form and store only a one-way
            scrambled version of it for a short time, to limit how many forms one connection can send.
          </p>
          <p>
            <strong>Listing views.</strong> We count how many times each listing is viewed. The count is a plain number and holds nothing about you.
          </p>
        </>
      ),
    },
    {
      id: "analytics-and-ads",
      heading: "Analytics, advertising and cookies",
      body: (
        <>
          <p>
            This site uses <strong>Google Tag Manager</strong> (container {GTM_CONTAINER_ID}) to load <strong>Google Analytics</strong> (measurement ID
            G-7JHGF26PVT). Analytics tells us how many people visit, which pages they read and roughly where they are, using cookies and similar
            identifiers set by Google. It also records when someone sends an enquiry or taps WhatsApp, phone or email, without the contents of the
            message.
          </p>
          <p>
            Our Analytics account is linked to our <strong>Google Ads</strong> account. This lets us see which adverts lead to enquiries and may let
            Google show our adverts to people who have visited the site before. Google may set its own cookies for this.
          </p>
          <p>
            We use this information in aggregate to improve the site and our advertising; it is our legitimate interest in running and promoting the
            business. You can limit it by blocking or deleting cookies in your browser, by installing the{" "}
            <a href="https://tools.google.com/dlpage/gaoptout" target="_blank" rel="noopener noreferrer">Google Analytics opt-out add-on</a>, or by
            turning off personalised ads in{" "}
            <a href="https://adssettings.google.com/" target="_blank" rel="noopener noreferrer">Google&rsquo;s ad settings</a>. The site works without
            them. You can read how Google uses this data at{" "}
            <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">policies.google.com</a>.
          </p>
        </>
      ),
    },
    {
      id: "who-we-share-with",
      heading: "Who we share it with",
      body: (
        <>
          <p>We do not sell your personal data. We share it only with the people and services that help us run the business:</p>
          <ul>
            <li>
              <strong>Our advisors</strong>, who see your enquiry so they can answer it. Where you ask about a particular property we may pass your
              name and contact details to its developer or owner, only to arrange what you asked for.
            </li>
            <li>
              <strong>Sanity</strong>, which hosts the website&rsquo;s content, such as listings and articles.
            </li>
            <li>
              <strong>Neon</strong>, the database that stores enquiries and newsletter sign-ups for our team.
            </li>
            <li>
              <strong>Vercel</strong>, which hosts and serves the website.
            </li>
            <li>
              <strong>Mailtrap</strong>, which delivers the emails that carry your enquiry to our team.
            </li>
            <li>
              <strong>Google</strong>, for Tag Manager, Analytics, Ads and Search Console.
            </li>
          </ul>
          <p>
            These providers act on our instructions and may store data outside Kenya, for example in the European Union or the United States. Where
            they do, we rely on their contractual commitments to protect it to a standard at least as high as the Data Protection Act 2019 requires.
            We may also disclose data where the law requires it.
          </p>
        </>
      ),
    },
    {
      id: "how-long",
      heading: "How long we keep it",
      body: (
        <ul>
          <li>
            <strong>Enquiries</strong>: while we are dealing with them and for up to three years after our last contact with you, so we can follow
            up on a purchase or tenancy, then we delete or anonymise them. Records we must keep for tax or anti-money-laundering reasons after a
            transaction are kept for as long as the law requires.
          </li>
          <li>
            <strong>Newsletter sign-ups</strong>: until you unsubscribe.
          </li>
          <li>
            <strong>Analytics data</strong>: Google keeps it for the period set in our Analytics account, at most 14 months, after which only totals
            remain.
          </li>
          <li>
            <strong>Spam-protection data</strong>: about a day.
          </li>
        </ul>
      ),
    },
    {
      id: "your-rights",
      heading: "Your rights",
      body: (
        <>
          <p>Under Kenya&rsquo;s Data Protection Act 2019 you have the right to:</p>
          <ul>
            <li>be told how your personal data is used, which is what this page is for;</li>
            <li>see the personal data we hold about you;</li>
            <li>have anything wrong or out of date corrected;</li>
            <li>have data deleted that is false, misleading or no longer needed;</li>
            <li>object to us using your data, including for marketing;</li>
            <li>withdraw your consent at any time, for example to the newsletter;</li>
            <li>receive your data in a common, machine-readable format and have it passed to someone else.</li>
          </ul>
          <p>
            To use any of these rights, write to {mail}. We will reply within 30 days, free of charge, and may ask you to confirm who you are first.
          </p>
          <p>
            If you are unhappy with how we have handled your data, you can complain to the Office of the Data Protection Commissioner (ODPC) at{" "}
            <a href="https://www.odpc.go.ke/" target="_blank" rel="noopener noreferrer">odpc.go.ke</a>. We would appreciate the chance to put
            things right first.
          </p>
        </>
      ),
    },
    {
      id: "security",
      heading: "Keeping it safe",
      body: (
        <p>
          The site is served over an encrypted connection. Enquiries are stored in a database that only signed-in Kaara staff can reach, and each
          staff member sees only what their role needs. No system is perfectly secure, so if we ever learn of a breach that puts your data at risk
          we will tell you and the Data Protection Commissioner as the law requires.
        </p>
      ),
    },
    {
      id: "children",
      heading: "Children",
      body: <p>This site is for adults looking at property. We do not knowingly collect data from anyone under 18.</p>,
    },
    {
      id: "changes",
      heading: "Changes to this policy",
      body: (
        <p>
          We will update this page when the way we use personal data changes, and change the date at the top. The{" "}
          <Link href="/terms">terms of use</Link> cover the rest of how the site works.
        </p>
      ),
    },
  ];

  return (
    <LegalPage
      settings={settings}
      eyebrow="Privacy"
      title="How we look after your data."
      intro={
        <p>
          This page explains, in plain English, what personal data we collect when you use this website or contact us, what we do with it, who
          helps us handle it and the rights you have under Kenya&rsquo;s Data Protection Act 2019.
        </p>
      }
      updated={PRIVACY_UPDATED}
      sections={sections}
    />
  );
}
