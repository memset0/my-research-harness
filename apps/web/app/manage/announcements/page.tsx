// /manage/announcements — cluster announcements (access_clusters); the super
// admin posts, edits and deletes them here.

import { notFound } from 'next/navigation'
import { ClusterAnnouncements } from '../../../components/cluster-announcements'
import { readIdentityFromHeaders } from '../../../lib/server/auth/request-context'
import { canAccessClusters } from '../../../lib/server/cluster/access'

export const metadata = {
  title: 'Announcements — memon',
}

export const dynamic = 'force-dynamic'

export default async function AnnouncementsPage() {
  if (!canAccessClusters(await readIdentityFromHeaders())) notFound()
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-2 p-3 md:p-4">
        <ClusterAnnouncements />
      </div>
    </div>
  )
}
