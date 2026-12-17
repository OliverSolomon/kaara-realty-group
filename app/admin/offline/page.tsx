import { PiWifiSlash } from "react-icons/pi";

export const metadata = { title: "Offline · Kaara" };

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-6 text-center">
      <div className="max-w-sm">
        <PiWifiSlash size={36} aria-hidden="true" className="mx-auto text-[#7fd0c1]" />
        <h1 className="mt-4 font-serif text-3xl">You are offline</h1>
        <p className="mt-2 text-sm leading-relaxed text-white/60">
          Kaara needs a connection to load this page. Anything you shared from your phone is kept and will upload when you are back online.
        </p>
        <a href="/admin" className="press mt-6 inline-flex min-h-11 items-center border border-[#4f9d8f] bg-[#2e7d6f] px-5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8]">
          Try again
        </a>
      </div>
    </main>
  );
}
