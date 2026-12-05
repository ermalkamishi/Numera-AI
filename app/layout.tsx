import type { Metadata } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import { Sidebar } from "@/components/Sidebar";
import { Topbar } from "@/components/Topbar";
import { SplashIntro } from "@/components/SplashIntro";
import { splashBootScript } from "@/lib/splash";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Numera AI Automations — Demo",
  description: "Demo of AI invoice automation and stock & supplier recommendations for Numera.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* decides before first paint whether the splash plays (no flash, no replay on refresh) */}
        <script dangerouslySetInnerHTML={{ __html: splashBootScript }} />
      </head>
      <body className="flex min-h-full">
        <SplashIntro />
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main className="flex-1 px-6 pb-10 lg:px-8">{children}</main>
        </div>
      </body>
    </html>
  );
}
