import { useNavigate, useSearchParams } from 'react-router'
import { BookSearch } from '@/features/books/BookSearch'

export function SearchPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Find a book</h1>
      <BookSearch autoFocus initialQuery={params.get('q') ?? ''} onOpen={(b) => navigate(`/book/${b.id}`)} />
    </section>
  )
}
