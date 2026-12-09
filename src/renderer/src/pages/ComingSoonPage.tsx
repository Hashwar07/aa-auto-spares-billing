import { Hammer } from 'lucide-react'
import { Card, PageHeader } from '@renderer/components/ui'

export function ComingSoonPage({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <Card className="flex flex-col items-center px-6 py-16 text-center">
        <Hammer className="mb-3 size-8 text-slate-400" />
        <div className="font-medium">Being built in Phase 1</div>
        <p className="mt-1 max-w-sm text-sm text-slate-500">
          This screen comes in the next update. The database and rules behind it are already in place.
        </p>
      </Card>
    </>
  )
}
