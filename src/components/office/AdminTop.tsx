"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "./api";

// Top bar of the team's admin pages: brand, admin sections, log out.
export default function AdminTop({
  adminName,
  sub,
  current,
}: {
  adminName: string;
  sub: string;
  current: "dashboard" | "vendors" | "catalog" | "insights";
}) {
  const router = useRouter();
  return (
    <header className="o-top">
      <a className="o-brand" href="/admin">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/logo.png" alt="" />
        <span>
          <b>Kashi Locals</b>
          <small>{sub}</small>
        </span>
      </a>
      <nav className="o-nav" aria-label="Admin">
        <Link href="/admin" aria-current={current === "dashboard" ? "page" : undefined}>
          Dashboard
        </Link>
        <Link href="/admin/vendors" aria-current={current === "vendors" ? "page" : undefined}>
          Vendors
        </Link>
        <Link href="/admin/catalog" aria-current={current === "catalog" ? "page" : undefined}>
          Catalogue
        </Link>
        <Link href="/admin/insights" aria-current={current === "insights" ? "page" : undefined}>
          Insights
        </Link>
      </nav>
      <span className="o-sp" />
      <button
        className="o-btn sm"
        onClick={async () => {
          await api("/api/auth/logout", "POST", {});
          router.replace("/admin/login");
          router.refresh();
        }}
        title={`Logged in as ${adminName}`}
      >
        Log out
      </button>
    </header>
  );
}
