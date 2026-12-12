export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-16 text-slate-900">
      <section className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm sm:p-12">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-700">
          Punto de venta local
        </p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
          Sistema de ventas
        </h1>
        <p className="mt-4 max-w-xl leading-7 text-slate-600">
          Base inicial del MVP. La API y la base de datos se ejecutan en este
          equipo; la emisión fiscal permanece en modo simulado durante el
          desarrollo.
        </p>
        <div className="mt-8 rounded-xl bg-slate-50 p-5">
          <h2 className="font-medium">Servicios de desarrollo</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Web: localhost:3000 | API: 127.0.0.1:3001 | Salud: /api/v1/health
          </p>
        </div>
      </section>
    </main>
  );
}
