import type { Metadata } from "next";
import { redirect } from "next/navigation";
import LoginForm from "@/components/office/LoginForm";
import { currentUser, portalHome } from "@/lib/auth";
import { testLoginHint } from "@/lib/test-logins";

export const metadata: Metadata = { title: "Team login" };

// Signed-in pages render per request (they read the session cookie and the database).
export const instant = false;

export default async function AdminLoginPage({ searchParams }: PageProps<"/admin/login">) {
  const user = await currentUser();
  if (user) redirect(portalHome(user.role));
  const { next } = await searchParams;
  const safeNext = typeof next === "string" && /^\/admin(\/|$)/.test(next) ? next : null;
  return (
    <main className="o-login">
      <LoginForm portal="admin" next={safeNext} testHint={testLoginHint("admin")} />
    </main>
  );
}
