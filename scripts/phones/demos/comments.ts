import type { CommentsProps } from "../../../src/Comments.core.ts"
import { Comments } from "../../../src/native/Comments.ts"
import { ada, alan, padded, scout } from "../demo.ts"

const comments: CommentsProps = {
	label: "Comments on ENG-12",
	me: ada,
	mentionables: [ada, alan, scout],
	now: "2026-12-04T10:00:00Z",
	locale: "en",
	timeZone: "UTC",
	threads: [
		{
			id: "th0",
			resolved: true,
			summary: "Exports keep the old column names until March.",
			comments: [
				{ id: "c0", actor: alan, body: "Renaming the columns breaks two dashboards.", at: "2026-12-02T09:00:00Z" },
				{ id: "c01", actor: ada, body: "Then we keep the old names for now.", at: "2026-12-02T09:20:00Z", mine: true },
			],
		},
		{
			id: "th1",
			comments: [
				{ id: "c1", actor: alan, body: "Can @Scout check the export?", at: "2026-12-04T09:00:00Z", reactions: [{ emoji: "👍", count: 1, mine: false }] },
				{ id: "c2", actor: ada, body: "On it.", at: "2026-12-04T09:30:00Z", mine: true },
			],
		},
		{ id: "th2", resolved: true, comments: [{ id: "c3", actor: alan, body: "Fixed.", at: "2026-12-03T09:00:00Z" }] },
	],
}

export default padded((h) => Comments(h, { props: comments }))
