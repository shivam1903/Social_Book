export function Placeholder({ title, note }: { title: string; note: string }) {
  return (
    <section>
      <h1 className="text-[1.9rem] leading-tight font-extrabold">{title}</h1>
      <p className="mt-2 text-stone-600">{note}</p>
    </section>
  )
}
