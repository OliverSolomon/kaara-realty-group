import Link from "next/link";
import RequestAccessForm from "./RequestAccessForm";

export const metadata = { title: "Request access" };

/** Public: someone without a login asks for one. Team managers approve or decline it in Team. */
export default function RequestAccessPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm border border-white/10 bg-[#171232] p-6 sm:p-8">
        <p className="font-serif text-sm uppercase tracking-[0.24em]">
          Kaara <span className="text-white/50">&amp; Co</span>
        </p>
        <h1 className="mt-6 font-serif text-3xl">Request access</h1>
        <p className="mt-2 text-sm text-white/60">For people who work with Kaara. An admin reviews each request.</p>
        <RequestAccessForm />
        <Link href="/admin/login" className="mt-4 flex min-h-11 w-full items-center justify-center text-xs text-white/55 underline underline-offset-4">
          Back to sign in
        </Link>
      </div>
    </main>
  );
}
