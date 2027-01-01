import type { Metadata, Viewport } from "next";
import { DialogHost } from "@/components/admin/Dialogs";
import { Inter, Playfair_Display, Montserrat } from "next/font/google";
import "../(site)/globals.css";

/**
 * The workspace reads in Inter: drawn for screens, with a tall x-height, open letter shapes and tabular figures, so long
 * days of lists, tables and forms stay easy on the eyes. The website's typefaces stay loaded for the article preview.
 * The .kworkspace rules at the end of globals.css apply it.
 */
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"] });
const montserrat = Montserrat({ variable: "--font-montserrat", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Kaara Workspace", template: "%s · Kaara Workspace" },
  applicationName: "Kaara Workspace",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Kaara", statusBarStyle: "black-translucent" },
  // Its own icon, so the workspace tab is never mistaken for the public website's.
  icons: {
    icon: [
      { url: "/admin-icons/favicon.svg", type: "image/svg+xml" },
      { url: "/admin-icons/favicon-48.png", sizes: "48x48", type: "image/png" },
    ],
    shortcut: "/admin-icons/favicon-48.png",
    apple: "/admin-icons/apple-touch-icon.png",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#100b28",
  colorScheme: "dark",
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${playfair.variable} ${montserrat.variable} kworkspace min-h-dvh bg-[#100b28] text-[#efebe3] antialiased`}>
        {children}
        <DialogHost />
      </body>
    </html>
  );
}
