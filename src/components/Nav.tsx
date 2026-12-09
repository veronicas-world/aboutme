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
            // Home is a jump back to the top, not a fresh visit that replays the opening.
            href={href === "/" ? "/#top" : href}
            prefetch={href === "/" ? false : undefined}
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
