import type { ActivityItem } from "../../../src/ActivityInbox.core.ts"
import { ActivityInbox } from "../../../src/native/ActivityInbox.ts"
import { ada, alan, scene } from "../demo.ts"

const activity: ReadonlyArray<ActivityItem> = [
	{ id: "a1", kind: "mention", actor: ada, context: "#design", snippet: "Can you check the spacing?", at: "2026-12-07T09:55:00Z", unread: true, href: "/" },
	{ id: "a2", kind: "reaction", actor: alan, context: "#design", snippet: "Shipped it", emoji: "🎉", others: 2, at: "2026-12-07T08:00:00Z", unread: false, href: "/" },
]

export default scene((h) => ActivityInbox(h, { props: { items: activity, filter: "all", now: "2026-12-07T10:00:00Z" } }))
