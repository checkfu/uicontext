import type { InboxProps } from "../../../src/Inbox.core.ts"
import { Inbox } from "../../../src/native/Inbox.ts"
import { scene } from "../demo.ts"

const inbox: InboxProps = {
	label: "Inbox",
	now: "2026-11-30T10:00:00Z",
	items: [
		{ id: "a", prefix: "ENG-41", title: "Export to CSV drops the last row", summary: "Scout needs a decision", at: "2026-11-30T09:40:00Z", read: false, needsYou: true, href: "/", actions: [{ id: "allow", label: "Allow", tone: "accent" }, { id: "deny", label: "Deny" }] },
		{ id: "b", prefix: "ENG-38", title: "Dark mode flickers on load", summary: "Ada mentioned you", at: "2026-11-30T08:10:00Z", read: false, href: "/" },
		{ id: "c", prefix: "DES-12", title: "New onboarding illustrations", summary: "Ben asked for review", at: "2026-11-29T16:00:00Z", read: true, href: "/" },
		{ id: "d", prefix: "ENG-30", title: "Flaky upload test", summary: "Completed since", closed: "Completed since", at: "2026-11-28T12:00:00Z", read: true, href: "/" },
	],
}

export default scene((h) => Inbox(h, { props: inbox }))
