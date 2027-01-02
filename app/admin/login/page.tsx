import Link from "next/link";
import LoginForm from "./LoginForm";

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string; email?: string; set?: string }>;
}) {
  const { denied, email, set } = await searchParams;
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm border border-white/10 bg-[#171232] p-6 sm:p-8">
        <p className="font-serif text-sm uppercase tracking-[0.24em]">
          Kaara <span className="text-white/50">&amp; Co</span>
        </p>
        <h1 className="mt-6 font-serif text-3xl">Staff sign in</h1>
        <LoginForm denied={denied === "1"} initialEmail={email?.slice(0, 200) ?? ""} passwordSet={set === "1"} />
        <Link href="/admin/request-access" className="mt-2 flex min-h-11 w-full items-center justify-center border-t border-white/10 pt-3 text-xs text-white/55 underline underline-offset-4">
          New here? Request access
        </Link>
      </div>
    </main>
  );
}
