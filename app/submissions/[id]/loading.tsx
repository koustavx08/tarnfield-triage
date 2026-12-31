/** The shape of the page, so nothing jumps when the submission arrives. */
export default function Loading() {
  const block = "animate-pulse rounded-lg bg-panel";
  return (
    <div className="lg:flex">
      <div aria-hidden className="h-24 bg-act lg:h-dvh lg:w-52 lg:shrink-0" />
      <main className="min-w-0 flex-1 px-4 py-6 lg:px-8">
        <div className="mx-auto w-full max-w-[1500px]">
          <p role="status" className="mb-5 text-soft">Opening the submission…</p>
          <div aria-hidden className={`mb-5 h-44 ${block}`} />
          <div aria-hidden className="grid gap-5 desk:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"><div className={`h-96 ${block}`} /><div className={`hidden h-96 desk:block ${block}`} /></div>
        </div>
      </main>
    </div>
  );
}
