import Image from "next/image";
import Link from "next/link";

const links = [
  { href: "/ejercitos", label: "Ejércitos" },
  { href: "/cartas", label: "Cartas" },
  { href: "/listas", label: "Listas" },
  { href: "/partida", label: "Partida" },
  { href: "/torneo", label: "Torneo" },
  { href: "/perfil", label: "Perfil" },
  { href: "/blog", label: "Blog" },
];

export function SiteHeader() {
  return (
    <header className="relative z-20 border-b border-[#a58b55]/30 bg-[#11110f]">
      <nav className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-3">
        <Link href="/" aria-label="Partida y Regreso, inicio">
          <Image
            src="/logo-partida-regreso.webp.png"
            alt="Partida y Regreso"
            width={330}
            height={120}
            priority
            className="h-auto w-[190px] md:w-[260px]"
          />
        </Link>
        <div className="flex flex-wrap gap-5 text-sm text-[#c8bea9] md:gap-8">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="transition hover:text-[#e2c47e]">
              {link.label}
            </Link>
          ))}
        </div>
      </nav>
    </header>
  );
}

export function SiteShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#11110f] text-[#eee6d5]">
      <SiteHeader />
      {children}
      <footer className="border-t border-[#a58b55]/25 px-6 py-9 text-center">
        <p className="font-serif tracking-[0.2em] text-[#c5a96b]">PARTIDA Y REGRESO</p>
        <p className="mt-3 text-xs text-[#817967]">Una comunidad. Una pasión. Infinitas batallas.</p>
      </footer>
    </div>
  );
}
