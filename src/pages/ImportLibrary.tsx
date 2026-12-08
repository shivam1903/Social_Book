import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router'
import { LibraryImporter } from '@/features/imports/LibraryImporter'

/** Bring a whole Goodreads or StoryGraph library in from its CSV export. */
export function ImportLibrary() {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Link
          to="/shelves"
          aria-label="Back to shelves"
          className="-ml-2 rounded-full p-2 hover:bg-stone-100"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <h1 className="text-xl font-bold">Bring your books over</h1>
      </div>
      <p className="-mt-2 text-sm text-stone-600">
        Move your whole Goodreads or StoryGraph library here: shelves, star ratings, dates read and reviews.
        The more you bring, the better your For you picks get from day one.
      </p>
      <LibraryImporter />
    </section>
  )
}
