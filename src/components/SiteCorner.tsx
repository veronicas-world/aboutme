import Link from "next/link";

export default function SiteCorner() {
  return (
    <>
      <div className="site-corner">
        <img src="/ornaments/corner-flourish.webp" alt="" width={502} height={790} decoding="async" />
        {/* Only the top curl is clickable so the rest of the art never covers page content. */}
        <Link href="/#top" prefetch={false} className="site-corner-home" />
      </div>
      <div className="site-corner site-corner-end" aria-hidden="true">
        {/* Phones get the short version: a long stem down the right edge would crowd the text. */}
        <picture>
          <source media="(width > 820px)" srcSet="/ornaments/corner-vine.webp" width={299} height={627} />
          <img src="/ornaments/corner-vine-short.webp" alt="" width={299} height={138} decoding="async" />
        </picture>
      </div>
    </>
  );
}
