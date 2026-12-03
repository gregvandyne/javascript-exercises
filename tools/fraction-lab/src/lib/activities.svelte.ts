// The teacher's activities, kept in their own game save (BRB.storage), so they follow the teacher to any device. Each
// is stored in the same compact form a shared one is saved in, and read back through the same checks, so a stale or
// hand-edited entry can shift an activity but never break it. Every change is saved as it happens; there is no Save
// button. Sharing (a student link, a class code, Assign) saves the activity on Oomba as a question set (lib/oomba.ts).

import { fromStored, newActivity, toItem, toStored, type Activity, type StoredActivity } from './activity.ts'
import type { KindName } from './kinds.ts'
import { SAVE_ERRORS, load, saveSet, store as keep } from './oomba.ts'

const LIST_KEY = 'fraction-lab-activities-v1'

export type SavedActivity = Activity & {
  id: string
  /** When it was last changed, for ordering the list. */
  savedAt: number
  /**
   * The problems were changed by hand since the settings last made them, so making a
   * new set asks first. Kept with the activity in the save, not in what students get.
   */
  edited?: boolean
  /** The question set it was last shared as (its link and class code). */
  setId?: string
  /** The item saved there then, so the editor can tell whether what's on screen is what students get. */
  shared?: string
}

type Stored = { id: string; savedAt: number; edited?: boolean; setId?: string; shared?: string; activity: unknown }

export const store = $state<{ list: SavedActivity[]; loaded: boolean }>({ list: [], loaded: false })

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `a${Date.now()}${Math.random().toString(36).slice(2, 8)}`
}

/** Read the save once (the SDK's storage is ready when the game starts). */
export function loadList() {
  if (store.loaded) return
  const raw = load(LIST_KEY)
  const list: SavedActivity[] = []
  if (Array.isArray(raw)) {
    for (const s of raw as Stored[]) {
      const activity = fromStored(s?.activity)
      if (activity && typeof s.id === 'string') {
        list.push({
          ...activity,
          id: s.id,
          savedAt: Number(s.savedAt) || 0,
          edited: s.edited === true,
          ...(typeof s.setId === 'string' ? { setId: s.setId } : {}),
          ...(typeof s.shared === 'string' ? { shared: s.shared } : {}),
        })
      }
    }
  }
  store.list = list
  store.loaded = true
}

export const getActivity = (id: string): SavedActivity | undefined => (loadList(), store.list.find((a) => a.id === id))

export function createActivity(kindName: KindName): SavedActivity {
  loadList()
  const activity: SavedActivity = { ...newActivity(kindName), id: newId(), savedAt: Date.now() }
  store.list = [activity, ...store.list]
  persist()
  return store.list[0]
}

/** Save an activity the editor has changed in place. */
export function saveActivity(id: string) {
  const activity = getActivity(id)
  if (!activity) return
  activity.savedAt = Date.now()
  persist()
}

export function deleteActivity(id: string) {
  store.list = store.list.filter((a) => a.id !== id)
  persist()
}

/** Newest first: the one a teacher touched last is most likely the one they want. */
export const sortedActivities = (): SavedActivity[] => (loadList(), [...store.list].sort((a, b) => b.savedAt - a.savedAt))

/** The activity as it stands, without the editor's bookkeeping. */
export function snapshot(a: SavedActivity): Activity {
  const { id: _id, savedAt: _savedAt, edited: _edited, setId: _setId, shared: _shared, ...activity } = $state.snapshot(a) as SavedActivity
  return activity
}

function persist() {
  keep(
    LIST_KEY,
    store.list.map(
      (a): Stored => ({
        id: a.id,
        savedAt: a.savedAt,
        ...(a.edited ? { edited: true } : {}),
        ...(a.setId ? { setId: a.setId } : {}),
        ...(a.shared ? { shared: a.shared } : {}),
        activity: toStored(snapshot(a)),
      }),
    ),
  )
}

// --- sharing ---

/** The question-set item for an activity (its compact form without the title). */
export const itemOf = (a: SavedActivity): StoredActivity => toItem(snapshot(a))
/** Is what's on screen what students get from its link? */
export const isShared = (a: SavedActivity) => !!a.setId && a.shared === JSON.stringify(itemOf(a))

/**
 * Save the activity on Oomba (again, under the same link and class code, when it was saved before), named with its
 * title in the teacher's list: its set id, or a message to show.
 */
export async function shareActivity(a: SavedActivity): Promise<{ id?: string; error?: string }> {
  const item = itemOf(a)
  let r = await saveSet(item, a.setId, a.title)
  // Someone else's set (a copy of a teacher's save made elsewhere): saved as a new one instead.
  if (r.error === 'notYours' || (r.error === 'none' && a.setId)) r = await saveSet(item, undefined, a.title)
  if (r.id) {
    a.setId = r.id
    a.shared = JSON.stringify(item)
    persist()
    return { id: r.id }
  }
  return { error: SAVE_ERRORS[r.error ?? 'offline'] ?? SAVE_ERRORS.offline }
}

/** The teacher's own set, opened from its link: the activity for it in their list (added when it isn't there). */
export function adopt(setId: string, activity: Activity): SavedActivity {
  loadList()
  const have = store.list.find((a) => a.setId === setId)
  if (have) return have
  const a: SavedActivity = { ...activity, id: newId(), savedAt: Date.now(), setId }
  a.shared = JSON.stringify(toItem(activity))
  store.list = [a, ...store.list]
  persist()
  return store.list[0]
}
