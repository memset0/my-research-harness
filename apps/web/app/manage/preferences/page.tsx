// /manage/preferences — Settings → Preferences, open to every signed-in
// account (`edit_own_preferences`). Values belong to the account and are
// cached in the browser; the route itself renders no project data.

import { notFound } from 'next/navigation'
import { SidebarProjectsPreferences } from '../../../components/sidebar-projects-preferences'
import { levelCan } from '../../../lib/server/auth/capabilities'
import { readAccountFromHeaders } from '../../../lib/server/auth/request-context'

export const metadata = {
  title: 'Preferences — memon',
}

export const dynamic = 'force-dynamic'

export default async function PreferencesPage() {
  if (!levelCan((await readAccountFromHeaders())?.level, 'edit_own_preferences')) notFound()
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div
        className="mx-auto flex w-full max-w-2xl flex-col gap-3 p-3 md:p-4"
        data-slot="preferences"
      >
        <h1 className="text-sm font-medium">Preferences</h1>
        <SidebarProjectsPreferences />
      </div>
    </div>
  )
}
