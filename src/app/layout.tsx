import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NodeWeaver Studio — Visible Tri-Engine AI Agent & Automation Workbench | Akash Jadon",
  description:
    "Interactive multi-engine AI automation studio featuring real visible node graphs across n8n, Make.com, and Zapier with autonomous Repair & Shield agents, Human-in-the-Loop gates, live webhook execution, scoped MCP, and evals.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased bg-[#F6F2EA] text-[#161513] font-sans">
        {children}
      </body>
    </html>
  );
}
