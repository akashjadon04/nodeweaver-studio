import type { Metadata } from "next";
import { JetBrains_Mono, Newsreader, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-serif",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "NodeWeaver Studio — Visible Tri-Engine AI Agent & Automation Workbench | Akash Jadon",
  description:
    "Interactive multi-engine AI automation studio featuring real visible node graphs across n8n, Make.com, and Zapier with autonomous Repair & Shield agents, Human-in-the-Loop gates, live webhook execution, scoped MCP, and evals.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${jakarta.variable} ${newsreader.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen antialiased bg-[#F6F2EA] text-[#161513] font-sans">
        {children}
      </body>
    </html>
  );
}
