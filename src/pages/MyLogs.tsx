import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { useMyLogs } from '@/features/logs/api'
import { LogList } from '@/features/logs/LogList'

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
      <h1 className="text-2xl font-semibold">Your logs</h1>
      <p className="-mt-2 text-sm text-stone-600">
        Your reading diary. Fix a day, the pages or the note, or add a quote from that sitting.
      </p>
      {isPending ? (
        <p className="text-stone-500">Opening the diary…</p>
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
