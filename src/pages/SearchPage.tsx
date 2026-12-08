import { Link, useNavigate, useSearchParams } from 'react-router'
import { BookSearch } from '@/features/books/BookSearch'

export function SearchPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h1 className="text-[1.9rem] leading-tight font-extrabold">Find a book</h1>
        <p className="mt-1 text-sm text-stone-500">
          Search by title or author. Have a pile to add?{' '}
          <Link to="/add-past" className="font-medium text-brand-600">
            Add from a photo or series
          </Link>
        </p>
      </div>
      <BookSearch autoFocus initialQuery={params.get('q') ?? ''} onOpen={(b) => navigate(`/book/${b.id}`)} />
    </section>
  )
}
