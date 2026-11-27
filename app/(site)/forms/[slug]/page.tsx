import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPool } from "@/lib/db";
import type { FormSettings, Question } from "@/lib/forms";
import FormClient from "./FormClient";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  try {
    const result = await getPool()?.query<{ title: string; description: string; questions: Question[]; settings: FormSettings; status: string; property_title: string | null }>(
      "SELECT title, description, questions, settings, status, property_title FROM forms WHERE slug = $1",
      [slug]
    );
    return result?.rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const form = await load((await params).slug);
  if (!form || form.status === "draft") return { title: "Form not found", robots: { index: false } };
  return {
    title: `${form.title} | Kaara Realty Group`,
    description: form.description.slice(0, 160) || "A short form from Kaara Realty Group.",
    robots: { index: false, follow: false },
    openGraph: { title: form.title, description: form.description.slice(0, 200), type: "website" },
  };
}

export default async function PublicFormPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ src?: string }> }) {
  const { slug } = await params;
  const form = await load(slug);
  if (!form || form.status === "draft") notFound();
  return (
    <main className="mx-auto min-h-[70vh] w-full max-w-2xl px-4 pb-24 pt-32 sm:px-6">
      <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-[#4f9d8f]">Kaara Realty Group{form.property_title ? ` · ${form.property_title}` : ""}</p>
      <h1 className="mt-3 font-serif text-4xl leading-tight">{form.title}</h1>
      {form.description && <p className="mt-3 text-base leading-relaxed text-white/65">{form.description}</p>}
      {form.status === "closed" ? (
        <p className="mt-10 border border-white/10 bg-white/[0.03] p-6 text-center text-white/70">This form is no longer taking responses. Thank you for your interest.</p>
      ) : (
        <FormClient slug={slug} questions={form.questions} confirmation={form.settings?.confirmation ?? "Thank you. Your answers have been sent."} source={(await searchParams).src ?? null} />
      )}
    </main>
  );
}
