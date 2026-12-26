
import Link from "next/link";
import Image from "next/image";

const sections = [
  {
    number: "01",
    name: "Ejércitos",
    description: "Descubre los ejércitos de la Tierra Media.",
    href: "/ejercitos",
  },
  {
    number: "02",
    name: "Cartas",
    description: "Consulta el catálogo de unidades, mejoras y mandos.",
    href: "/cartas",
  },
  {
    number: "03",
    name: "Listas",
    description: "Construye tu ejército y prepara la estrategia.",
    href: "/listas",
  },
  {
    number: "04",
    name: "Partida",
    description: "Prepara una partida compartida con otro jugador.",
    href: "/partida",
  },
  {
    number: "05",
    name: "Torneo",
    description: "Consulta la base de futuras herramientas de torneo.",
    href: "/torneo",
  },
  {
    number: "06",
    name: "Perfil",
    description: "Accede a tu cuenta y conserva tus listas.",
    href: "/perfil",
  },
  {
    number: "07",
    name: "Blog",
    description: "Historias, novedades y consejos de la comunidad.",
    href: "/blog",
  },
  {
    number: "08",
    name: "Administración",
    description: "Gestiona ejércitos, cartas y publicaciones.",
    href: "/admin",
  },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-[#11110f] text-[#eee6d5]">

      {/* CABECERA Y LOGOTIPO */}
      <header className="relative z-20 border-b border-[#a58b55]/30 bg-[#11110f]">
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3">

          <Link href="/">
            <Image
              src="/logo-partida-regreso.webp.png"
              alt="Partida y Regreso"
              width={330}
              height={120}
              priority
              className="h-auto w-[230px] md:w-[330px]"
            />
          </Link>

          <div className="flex flex-wrap gap-4 text-sm text-[#c8bea9] md:gap-6">
            <Link href="/ejercitos">Ejércitos</Link>
            <Link href="/cartas">Cartas</Link>
            <Link href="/listas">Listas</Link>
            <Link href="/partida">Partida</Link>
            <Link href="/torneo">Torneo</Link>
            <Link href="/perfil">Perfil</Link>
            <Link href="/blog">Blog</Link>
            <Link href="/admin">Admin</Link>
          </div>

        </nav>
      </header>

      {/* PORTADA DE LOS ARGONATH */}
      <section className="relative flex min-h-[80vh] items-center justify-center overflow-hidden px-6 text-center">

        <Image
          src="/fondo-portada.webp.jpg"
          alt="Los monumentales Argonath entre montañas"
          fill
          priority
          sizes="100vw"
          className="object-cover object-[center_25%]"
        />

        <div className="absolute inset-0 bg-black/40" />

        <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-[#11110f]" />

        <div className="relative z-10 mx-auto max-w-4xl py-24">

          <p className="mb-8 text-xs uppercase tracking-[0.35em] text-[#e2c47e]">
           El tablero está listo, las piezas se mueven.
          </p>

          <h1 className="font-serif text-5xl font-bold leading-tight text-[#f0dfb8] md:text-7xl">
            UN MUNDO
            <span className="block text-3xl font-normal tracking-[0.25em] text-[#d5b875] md:text-5xl">
              DE LEYENDAS
            </span>
          </h1>

          <div className="mx-auto my-9 h-px w-32 bg-[#c5a96b]" />

          <p className="mx-auto max-w-2xl text-lg leading-8 text-white/85">
            El lugar donde las grandes historias, los ejércitos legendarios
            y la pasión por el juego se encuentran.
          </p>

          <a
            href="#explorar"
            className="mt-10 inline-block border border-[#d5b875] px-9 py-4 text-xs uppercase tracking-[0.25em] text-[#f0dfb8] transition hover:bg-[#d5b875] hover:text-[#11110f]"
          >
            Explorar nuestro mundo
          </a>

        </div>
      </section>

      {/* SECCIONES PRINCIPALES */}
      <section id="explorar" className="mx-auto max-w-7xl px-6 py-20">

        <div className="mb-14 text-center">

          <p className="mb-4 text-xs uppercase tracking-[0.35em] text-[#b69a61]">
            Tu aventura comienza aquí
          </p>

          <h2 className="font-serif text-3xl text-[#e5d4ad] md:text-4xl">
            Explora nuestro universo
          </h2>

        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">

          {sections.map((section) => (
            <a
              key={section.number}
              id={`seccion-${section.number}`}
              href={section.href}
              className="group border border-[#a58b55]/25 bg-[#1a1915] p-7 transition hover:-translate-y-1 hover:border-[#c5a96b]"
            >

              <span className="text-sm tracking-widest text-[#a58b55]">
                {section.number}
              </span>

              <h3 className="mt-8 font-serif text-2xl text-[#e5d4ad]">
                {section.name}
              </h3>

              <p className="mt-4 text-sm leading-6 text-[#aaa18e]">
                {section.description}
              </p>

              <p className="mt-8 text-xs uppercase tracking-widest text-[#c5a96b]">
                Descubrir →
              </p>

            </a>
          ))}

        </div>
      </section>

      {/* PIE DE PÁGINA */}
      <footer className="border-t border-[#a58b55]/25 px-6 py-10 text-center">

        <p className="font-serif tracking-[0.2em] text-[#c5a96b]">
          PARTIDA Y REGRESO
        </p>

        <p className="mt-3 text-xs text-[#817967]">
          Una comunidad. Una pasión. Infinitas batallas.
        </p>

        <p className="mt-5 text-xs text-[#625d51]">
          Proyecto en construcción
        </p>

      </footer>

    </main>
  );
}


