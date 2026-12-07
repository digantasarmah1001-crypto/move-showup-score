import type { Metadata, Viewport } from "next";
import Shell from "@/components/Shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "MOVE! · Tonight's plans",
  description: "Join a plan in the next few hours with ID-verified people who actually show up.",
  icons: { icon: `${process.env.NEXT_PUBLIC_BASE_PATH}/logo.svg` },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0E1116" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
