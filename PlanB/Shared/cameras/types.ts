/*
  What a camera tells the system. Only words and numbers travel: no picture, no face, no identity. The
  detector (Vision) runs in a browser next to the camera, counts people in each table's zone and at the
  door, and names objects left on a table after its guests have gone. The Backend never sees the video.
*/

/** People counted inside each table's zone, as of the moment the camera sent it. */
export interface TableCount { people: number; ts: number; camera: string }

/** One report from a detector. */
export interface CameraReport {
  camera: string
  /** rises with every report; a repeated report (a retry) is not counted twice at the door */
  seq: number
  /** people per table zone */
  tables?: Record<string, number>
  /** objects (COCO names: handbag, cell phone, laptop, ...) seen on a table that has had nobody at it for a while */
  left?: Record<string, string[]>
  /** people who crossed the door line since the last report */
  entrance?: { in: number; out: number }
}

/** People who came in and went out on one day, counted at the door. */
export interface DayVisits { day: string; entered: number; left: number }

export interface CameraInfo { id: string; lastSeen: number }

/** Something a camera saw left on a table after its guests went. */
export interface LostItem {
  id: string
  table: string
  ts: number
  objects: string[]
  status: 'open' | 'returned' | 'dismissed'
  /** the guest of the table's last order was sent a message about it */
  notified: boolean
}

/** A detector that has been silent this long is treated as off, and its counts as stale. */
export const CAMERA_FRESH_MS = 60_000

/** Objects worth telling a guest about. COCO-SSD names. */
export const LOSABLE = ['backpack', 'handbag', 'suitcase', 'umbrella', 'cell phone', 'laptop', 'book', 'remote', 'teddy bear'] as const

export const OBJECT_NAMES: Record<string, [ar: string, en: string]> = {
  backpack: ['حقيبة ظهر', 'backpack'], handbag: ['حقيبة يد', 'handbag'], suitcase: ['حقيبة سفر', 'suitcase'], umbrella: ['مظلة', 'umbrella'],
  'cell phone': ['هاتف', 'phone'], laptop: ['حاسوب محمول', 'laptop'], book: ['كتاب', 'book'], remote: ['جهاز تحكم', 'remote'], 'teddy bear': ['لعبة', 'toy']
}
