"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, ShieldCheck, UserPlus } from "lucide-react";

export default function NodeWeaverSignUpPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        setError(data.message || data.error?.message || "Could not create operator account.");
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("Network error while provisioning account.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F2EA] text-[#161513] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-5xl rounded-3xl border border-[#DDD4C3] bg-[#FFFDF9] shadow-[0_24px_60px_-20px_rgba(22,21,19,0.16)] overflow-hidden grid grid-cols-1 md:grid-cols-2">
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
            Create Operator Account
          </h1>
          <p className="mt-1.5 text-sm text-[#5C574F]">
            Provision your own isolated Neon Postgres tables for tri-engine runs, Dead Letter recovery, and HMAC audit receipts.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {error && (
              <div className="rounded-xl border border-[#FDBA74] bg-[#FFF7ED] px-3.5 py-2.5 text-xs font-semibold text-[#C2410C]">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="nw-name" className="block text-xs font-bold uppercase tracking-wide text-[#5C574F] mb-1.5">
                Full Name
              </label>
              <input
                id="nw-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Maya Patel"
                className="w-full rounded-xl border border-[#DDD4C3] bg-white px-3.5 py-2.5 text-sm text-[#161513] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
              />
            </div>

            <div>
              <label htmlFor="nw-signup-email" className="block text-xs font-bold uppercase tracking-wide text-[#5C574F] mb-1.5">
                Work Email
              </label>
              <input
                id="nw-signup-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="maya@company.com"
                className="w-full rounded-xl border border-[#DDD4C3] bg-white px-3.5 py-2.5 text-sm text-[#161513] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
              />
            </div>

            <div>
              <label htmlFor="nw-signup-password" className="block text-xs font-bold uppercase tracking-wide text-[#5C574F] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="nw-signup-password"
                  type={showPw ? "text" : "password"}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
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
              <UserPlus className="h-4 w-4" />
              {busy ? "Creating isolated workspace..." : "Create Isolated Studio Account"}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-[#5C574F]">
            Already have an account?{" "}
            <Link href="/signin" className="font-bold text-[#161513] underline">
              Sign in
            </Link>
          </p>
        </div>

        <div className="hidden md:flex flex-col justify-between bg-[#FAF7F0] border-l border-[#DDD4C3] p-10">
          <div className="space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DDD4C3] bg-white px-3 py-1 font-code text-[11px] font-semibold text-[#0F766E]">
              <ShieldCheck className="h-3.5 w-3.5" />
              MULTI-USER POSTGRES STORAGE
            </span>
            <h2 className="font-editorial text-3xl leading-tight text-[#161513]">
              Start fresh with zero cross-account leakage.
            </h2>
            <p className="text-sm leading-relaxed text-[#5C574F]">
              Your runs, webhook targets, repair patches, and financial approvals never mix with other operators or browser tabs. Log in anywhere to resume seamlessly.
            </p>
          </div>
          <div className="rounded-2xl border border-[#E5DEC9] bg-white p-4 font-code text-xs text-[#5C574F] space-y-1.5">
            <div>Auth: Better Auth + Scrypt Password Hashing</div>
            <div>SQL: Neon Postgres Serverless (`nw_runs`, `nw_dlq`, `nw_audit`)</div>
            <div>Governance: Prompt Shield + $100 HITL + HMAC-SHA256</div>
          </div>
        </div>
      </div>
    </div>
  );
}
