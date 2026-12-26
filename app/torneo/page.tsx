import { SiteShell } from "@/components/site-shell";

export default function TournamentPage() {
  return (
    <SiteShell>
      <main className="mx-auto max-w-5xl px-5 py-12 sm:px-8">
        <p className="text-xs uppercase tracking-[0.3em] text-[#b69a61]">Competición</p>
        <h1 className="mt-3 font-serif text-4xl text-[#f0dfb8]">Torneo</h1>
        <p className="mt-3 max-w-2xl text-[#aaa18e]">La base para organizar torneos, rondas y clasificaciones está preparada para iterar.</p>
        <section className="mt-8 border border-[#a58b55]/25 bg-[#1a1915] p-8">
          <p className="text-xs uppercase tracking-[0.2em] text-[#a58b55]">Estado</p>
          <h2 className="mt-2 font-serif text-2xl text-[#e5d4ad]">Aún no hay torneos</h2>
          <p className="mt-3 text-sm leading-6 text-[#aaa18e]">Cuando se implemente la gestión de eventos, aquí aparecerán los torneos disponibles y sus participantes.</p>
        </section>
      </main>
    </SiteShell>
  );
}
