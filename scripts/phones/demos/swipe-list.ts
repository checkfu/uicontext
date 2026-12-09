import type { SwipeItem } from "../../../src/SwipeList.core.ts"
import { SwipeList } from "../../../src/native/SwipeList.ts"
import { scene } from "../demo.ts"

const mail: ReadonlyArray<SwipeItem> = [
	{ id: "m1", title: "Invoice 1042", description: "Due Friday", meta: "9:41", unread: true },
	{ id: "m2", title: "Standup notes", description: "Three things for today", meta: "2d", glyph: { _tag: "Person", id: "ada", name: "Ada Lovelace", agent: false } },
	{ id: "m3", title: "Design review", description: "Moved to Thursday", meta: "3d" },
]

export default scene((h) => SwipeList(h, { props: { label: "Inbox", items: mail, left: { id: "archive", label: "Archive", tone: "danger", removes: true }, right: { id: "read", label: "Mark read", tone: "info" } } }))
