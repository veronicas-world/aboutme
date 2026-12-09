import Link from "next/link";

export default function SiteCorner() {
  return (
    <div className="site-corner">
      <img src="/ornaments/corner-flourish.webp" alt="" width={502} height={790} decoding="async" />
      {/* Only the top curl is clickable so the rest of the art never covers page content. */}
      <Link href="/#top" prefetch={false} className="site-corner-home" />
    </div>
  );
}
