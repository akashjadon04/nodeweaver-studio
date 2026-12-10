"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, Lock, PlayCircle, ShieldCheck } from "lucide-react";

export default function NodeWeaverSignInPage() {
  const [email, setEmail] = useState("akash@akashworks.online");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const navigateNext = () => {
    const nextParam =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("next")
        : null;
    const target = nextParam && nextParam.startsWith("/") ? nextParam : "/";
    window.location.assign(target);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        setError(data.message || data.error?.message || "Invalid email or password.");
        return;
      }
      navigateNext();
    } catch {
      setError("Connection timed out or interrupted. Please try signing in again.");
    } finally {
      setBusy(false);
    }
  };

  const handleDemoLaunch = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/demo", {
        method: "POST",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        setError("Failed to start demo operator session.");
        return;
      }
      navigateNext();
    } catch {
      setError("Network error launching demo session.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F2EA] text-[#161513] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-5xl rounded-3xl border border-[#DDD4C3] bg-[#FFFDF9] shadow-[0_24px_60px_-20px_rgba(22,21,19,0.16)] overflow-hidden grid grid-cols-1 md:grid-cols-2">
        {/* Left Auth Form */}
        <div className="p-6 sm:p-10 flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-8">
            <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
              <rect width="36" height="36" rx="9" fill="#161513" />
              <circle cx="11" cy="18" r="3" fill="#EA4B71" />
              <circle cx="25" cy="11" r="3" fill="#10B981" />
              <circle cx="25" cy="25" r="3" fill="#F59E0B" />
              <path
                d="M14 18H18.5C20.5 18 20.5 11 22 11M18.5 18C20.5 18 20.5 25 22 25"
                stroke="#FFFDF9"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
            <div>
              <div className="text-lg font-extrabold tracking-tight text-[#161513]">
                NodeWeaver Studio
              </div>
              <div className="font-code text-[10px] uppercase tracking-wider text-[#5C574F]">
                Built by Akash Jadon · Neon Postgres SQL
              </div>
            </div>
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-[#161513]">
            Sign in to your automation bench
          </h1>
          <p className="mt-1.5 text-sm text-[#5C574F]">
            Every operator account gets isolated tri-engine runs, DLQ self-healing logs, and cryptographic audit trails in Neon Postgres.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {error && (
              <div className="rounded-xl border border-[#FDBA74] bg-[#FFF7ED] px-3.5 py-2.5 text-xs font-semibold text-[#C2410C]">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="nw-email" className="block text-xs font-bold uppercase tracking-wide text-[#5C574F] mb-1.5">
                Operator Email
              </label>
              <input
                id="nw-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-xl border border-[#DDD4C3] bg-white px-3.5 py-2.5 text-sm text-[#161513] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
              />
            </div>

            <div>
              <label htmlFor="nw-password" className="block text-xs font-bold uppercase tracking-wide text-[#5C574F] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="nw-password"
                  type={showPw ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-[#DDD4C3] bg-white px-3.5 py-2.5 pr-10 text-sm text-[#161513] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
                />
                <button
                  type="button"
                  aria-label={showPw ? "Hide password" : "Show password"}
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5C574F] hover:text-[#161513] cursor-pointer"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#161513] hover:bg-[#2B2926] text-[#FFFDF9] py-2.5 text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
            >
              <Lock className="h-4 w-4" />
              {busy ? "Signing in..." : "Sign In"}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleDemoLaunch}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#0F766E]/30 bg-[#ECFDF5] hover:bg-[#D1FAE5] py-2.5 text-sm font-bold text-[#0F766E] transition-colors cursor-pointer disabled:opacity-60"
            >
              <PlayCircle className="h-4 w-4" />
              Launch Demo Operator (Akash Jadon)
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-[#5C574F]">
            New team member or client?{" "}
            <Link href="/signup" className="font-bold text-[#161513] underline">
              Create isolated account
            </Link>
          </p>
        </div>

        {/* Right Editorial Spec Card */}
        <div className="hidden md:flex flex-col justify-between bg-[#FAF7F0] border-l border-[#DDD4C3] p-10">
          <div className="space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DDD4C3] bg-white px-3 py-1 font-code text-[11px] font-semibold text-[#0F766E]">
              <ShieldCheck className="h-3.5 w-3.5" />
              PER-USER SQL TENANT ISOLATION
            </span>
            <h2 className="font-editorial text-3xl leading-tight text-[#161513]">
              Compile, heal, and prove every workflow execution across n8n, Make.com &amp; Zapier.
            </h2>
            <p className="text-sm leading-relaxed text-[#5C574F]">
              Powered by Drizzle ORM + Neon Serverless Postgres and Better Auth scrypt sessions. Every node proof, webhook dispatch, DLQ replay, and $100+ HITL sign-off belongs solely to your account.
            </p>
          </div>

          <div className="space-y-2.5 rounded-2xl border border-[#E5DEC9] bg-white p-4 font-code text-xs text-[#161513]">
            <div className="flex items-center justify-between">
              <span className="text-[#5C574F]">n8n Engine</span>
              <span className="font-bold text-[#EA4B71]">node:vm +Webhook JSON</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#5C574F]">Make.com Engine</span>
              <span className="font-bold text-[#10B981]">Router + Self-Heal</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#5C574F]">Zapier Engine</span>
              <span className="font-bold text-[#D97706]">Paths + HITL Gate</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
