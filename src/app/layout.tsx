import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RelayFlow AI — Multi-Engine Agent & ClientOps Automation Platform | Akash Jadon",
  description:
    "Autonomous Agency & Shopify ClientOps orchestrator with 5 AI agents, prompt-injection shield, quote grounding, HITL approvals, scoped MCP server, and live execution across n8n, Make.com, and Zapier.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
