"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { nav } from "@/content/site";

export default function Nav() {
  const pathname = usePathname();

  return (
    <nav id="site-navigation" className="site-footer-nav" aria-label="Main" tabIndex={-1}>
      {nav.map(({ href, label }) => {
        const current = pathname === href;
        const active = current || pathname?.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            className={active ? "active" : undefined}
            aria-current={current ? "page" : undefined}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
