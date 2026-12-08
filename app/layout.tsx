import type { Metadata } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import { Sidebar } from "@/components/Sidebar";
import { Topbar } from "@/components/Topbar";
import { SplashIntro } from "@/components/SplashIntro";
import { splashBootScript } from "@/lib/splash";
import "./globals.css";
import { cn } from "@/lib/utils";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";


const inter = Inter({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Numera AI Automations — Demo",
  description: "Demo of AI invoice automation and stock & supplier recommendations for Numera.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={cn("h-full font-sans antialiased", inter.variable, geistMono.variable)} suppressHydrationWarning>
      <head>
        {/* decides before first paint whether the splash plays (no flash, no replay on refresh) */}
        <script dangerouslySetInnerHTML={{ __html: splashBootScript }} />
      </head>
      <body className="flex min-h-full">
        <TooltipProvider delayDuration={200}>
          <SplashIntro />
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <Topbar />
            <main className="min-w-0 flex-1 px-4 pb-10 sm:px-6 lg:px-8">{children}</main>
          </div>
          {/* the demo has no dark mode, so toasts are always light */}
          <Toaster theme="light" position="bottom-right" richColors closeButton />
        </TooltipProvider>
      </body>
    </html>
  );
}
