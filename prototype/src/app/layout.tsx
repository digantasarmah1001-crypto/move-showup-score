import type { Metadata, Viewport } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import Shell from "@/components/Shell";
import "./globals.css";

const sans = Schibsted_Grotesk({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-sans", display: "swap" });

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

// Runs before the first paint: a signed-in member who is about to get the welcome screen sees its picture
// straight away, instead of the plain loading screen for a moment. The welcome screen then takes over.
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const SPLASH_FIRST_PAINT = `(function(){try{
if(sessionStorage.getItem("move-splash-seen")==="1")return;
if(/\\/(welcome|join|tester|admin|credits)/.test(location.pathname))return;
var off=0,signed=false,c=JSON.parse(localStorage.getItem("move-cache-v1")||"null");
if(c&&c.account&&c.me){signed=true;off=Number(localStorage.getItem("move-clock")||0)||0;}
else{var l=JSON.parse(localStorage.getItem("move-proto-v2")||"null");if(l&&l.me){signed=true;off=Number(l.clockOffset||0)||0;}}
if(!signed)return;
var h=new Date(Date.now()+off).getHours();
var s=h>=5&&h<12?"morning":h>=12&&h<18?"afternoon":h>=18&&h<21?"evening":"night";
var sky={morning:"#808199",afternoon:"#006dc3",evening:"#5f485e",night:"#002465"}[s];
var d=document.documentElement;d.classList.add("splash-pending");
d.style.setProperty("--pending-sky",sky);d.style.setProperty("--pending-art","url(${BASE}/img/scene-"+s+".jpg)");
setTimeout(function(){d.classList.remove("splash-pending")},5000);
}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={sans.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SPLASH_FIRST_PAINT }} />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
