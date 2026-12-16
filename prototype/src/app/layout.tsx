import type { Metadata, Viewport } from "next";
import { Kaushan_Script, Schibsted_Grotesk } from "next/font/google";
import Shell from "@/components/Shell";
import "./globals.css";

const sans = Schibsted_Grotesk({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-sans", display: "swap" });
// Brush script for the welcome screen's tagline only.
const script = Kaushan_Script({ subsets: ["latin"], weight: "400", variable: "--font-script", display: "swap" });

export const metadata: Metadata = {
  title: "MOVE! · Plans starting soon",
  description: "Join a plan in the next few hours with ID-verified people who actually show up.",
  icons: { icon: `${process.env.NEXT_PUBLIC_BASE_PATH}/logo.svg`, apple: `${process.env.NEXT_PUBLIC_BASE_PATH}/icon-192.png` },
  manifest: `${process.env.NEXT_PUBLIC_BASE_PATH}/manifest.webmanifest`,
  appleWebApp: { capable: true, title: "MOVE!", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#FFF8F1" }, { media: "(prefers-color-scheme: dark)", color: "#1C1714" }],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${script.variable}`}>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
