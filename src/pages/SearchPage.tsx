import { useNavigate } from 'react-router'
import { BookSearch } from '@/features/books/BookSearch'

export function SearchPage() {
  const navigate = useNavigate()
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Find a book</h1>
      <BookSearch autoFocus onOpen={(b) => navigate(`/book/${b.id}`)} />
    </section>
  )
}
