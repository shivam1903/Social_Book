import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { useMyLogs } from '@/features/logs/api'
import { LogList } from '@/features/logs/LogList'
import { copy } from '@/copy'

/** Every log you've made, to look back on and fix. `?edit=<log id>` opens one for editing. */
export function MyLogs() {
  const [params] = useSearchParams()
  const editId = params.get('edit')
  const [limit, setLimit] = useState(editId ? 200 : 30)
  const { data, isPending } = useMyLogs(limit)
  return (
    <section className="flex flex-col gap-4">
      <Link to="/profile" className="flex items-center gap-1 text-sm text-stone-600">
        <ArrowLeft className="size-4" aria-hidden /> Profile
      </Link>
      <h1 className="text-[1.9rem] leading-tight font-extrabold">Your logs</h1>
      <p className="-mt-2 text-sm text-stone-600">{copy.hints.diary}</p>
      {isPending ? (
        <p className="text-stone-500">{copy.loading.diary}</p>
      ) : (
        <LogList logs={data?.logs ?? []} editId={editId} />
      )}
      {data?.more && (
        <Button variant="outline" onClick={() => setLimit((l) => l + 30)}>
          Show more
        </Button>
      )}
    </section>
  )
}
