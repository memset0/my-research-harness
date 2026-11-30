'use client'

// /manage/announcements: the super admin's notices about the GPU clusters.
// Opening the page marks everything it shows as seen for this account.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  type Announcement,
  deleteAnnouncement,
  editAnnouncement,
  fetchAnnouncements,
  fetchUnreadAnnouncements,
  markAnnouncementsSeen,
  postAnnouncement,
} from '../lib/announcements-api'
import { ANNOUNCEMENT_KINDS, type AnnouncementKind } from '../lib/dto/announcements'
import { formatRelativeTime } from '../lib/format-relative-time'
import { queryKeys } from '../lib/query-keys'
import { Markdown } from './markdown'
import { useAccount } from './session-provider'
import { Alert, AlertDescription } from './ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'
import { Skeleton } from './ui/skeleton'
import { Textarea } from './ui/textarea'

const KIND_LABEL: Record<AnnouncementKind, string> = {
  maintenance: 'Maintenance',
  incident: 'Incident',
  release: 'Release',
  notice: 'Notice',
}

export function ClusterAnnouncements() {
  const queryClient = useQueryClient()
  const account = useAccount()
  const canPost = account?.capabilities.includes('post_announcements') === true
  const [editing, setEditing] = useState<Announcement | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Announcement | null>(null)
  // The cursor as it stood when the page opened: newer entries are marked New.
  const [seenAtOpen, setSeenAtOpen] = useState<number | null>(null)

  const list = useQuery({ queryKey: queryKeys.announcements(), queryFn: fetchAnnouncements })
  const unread = useQuery({
    queryKey: queryKeys.announcementsUnread(),
    queryFn: fetchUnreadAnnouncements,
  })

  const newest = list.data?.announcements[0]?.id ?? 0
  const cursor = unread.data?.seen_through
  useEffect(() => {
    if (cursor === undefined) return
    setSeenAtOpen((previous) => previous ?? cursor)
    if (newest > cursor)
      void markAnnouncementsSeen(newest).then(() =>
        queryClient.invalidateQueries({ queryKey: queryKeys.announcementsUnread() }),
      )
  }, [cursor, newest, queryClient])

  const remove = useMutation({
    mutationFn: (id: number) => deleteAnnouncement(id),
    onSuccess: () => {
      toast.success('Announcement deleted')
      void queryClient.invalidateQueries({ queryKey: queryKeys.announcements() })
    },
    onError: (error: Error) => toast.error(error.message),
    onSettled: () => setDeleting(null),
  })

  return (
    <div className="flex flex-col gap-2" data-slot="cluster-announcements">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-sm font-medium">Announcements</h1>
        {canPost && (
          <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
            <Plus /> New announcement
          </Button>
        )}
      </div>
      {list.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : list.error ? (
        <Alert variant="destructive">
          <AlertDescription>{(list.error as Error).message}</AlertDescription>
        </Alert>
      ) : list.data.announcements.length === 0 ? (
        <p className="text-xs text-muted-foreground">No announcements yet.</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {list.data.announcements.map((item) => (
            <li key={item.id} className="flex flex-col gap-1 px-3 py-2" data-announcement={item.id}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={item.kind === 'incident' ? 'destructive' : 'secondary'}>
                  {KIND_LABEL[item.kind]}
                </Badge>
                <span className="text-sm font-medium">{item.title}</span>
                {seenAtOpen !== null && item.id > seenAtOpen && <Badge>New</Badge>}
                <span
                  className="text-xs text-muted-foreground"
                  title={item.updated_at ? `edited ${item.updated_at}` : item.created_at}
                >
                  #{item.id} · {item.author} · {formatRelativeTime(item.created_at)}
                  {item.updated_at ? ' · edited' : ''}
                </span>
                {canPost && (
                  <span className="ml-auto flex gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      aria-label="Edit announcement"
                      onClick={() => setEditing(item)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      aria-label="Delete announcement"
                      onClick={() => setDeleting(item)}
                    >
                      <Trash2 />
                    </Button>
                  </span>
                )}
              </div>
              {item.body.trim() && (
                <Markdown className="text-sm" artifactLinks={null}>
                  {item.body}
                </Markdown>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <AnnouncementDialog
          announcement={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete announcement #{deleting?.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleting?.title}” disappears for every reader. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={() => deleting && remove.mutate(deleting.id)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function AnnouncementDialog({
  announcement,
  onClose,
}: {
  announcement: Announcement | null
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState(announcement?.title ?? '')
  const [kind, setKind] = useState<AnnouncementKind>(announcement?.kind ?? 'maintenance')
  const [body, setBody] = useState(announcement?.body ?? '')
  const save = useMutation({
    mutationFn: () =>
      announcement
        ? editAnnouncement(announcement.id, { title, kind, body })
        : postAnnouncement({ title, kind, body }),
    onSuccess: () => {
      toast.success(announcement ? 'Announcement updated' : 'Announcement posted')
      void queryClient.invalidateQueries({ queryKey: queryKeys.announcements() })
      onClose()
    },
    onError: (error: Error) => toast.error(error.message),
  })
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {announcement ? `Edit announcement #${announcement.id}` : 'New announcement'}
          </DialogTitle>
          <DialogDescription>
            Every cluster user sees it; agents fetch it with <code>memon news</code>.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            save.mutate()
          }}
        >
          <div className="flex gap-2">
            <div className="flex flex-1 flex-col gap-1">
              <Label htmlFor="announcement-title">Title</Label>
              <Input
                id="announcement-title"
                value={title}
                maxLength={120}
                onChange={(event) => setTitle(event.target.value)}
                required
              />
            </div>
            <div className="flex w-36 flex-col gap-1">
              <Label htmlFor="announcement-kind">Kind</Label>
              <Select value={kind} onValueChange={(value) => setKind(value as AnnouncementKind)}>
                <SelectTrigger id="announcement-kind" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ANNOUNCEMENT_KINDS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {KIND_LABEL[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="announcement-body">Body (Markdown)</Label>
            <Textarea
              id="announcement-body"
              rows={8}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="What happened, why, and what readers should do."
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending || title.trim() === ''}>
              {announcement ? 'Save' : 'Post'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
