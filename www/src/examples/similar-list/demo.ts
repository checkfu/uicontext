import type { Html } from "effect/ui/html"
import { mostAlike } from "../../../../src/domain/Similarity.ts"
import { SimilarList } from "../../../../src/SimilarList.ts"

const issues = [
	{ id: "PLT-44", title: "Retry webhooks with exponential backoff", closed: false },
	{ id: "PLT-12", title: "Webhook signatures with a shared secret", closed: true },
	{ id: "MOB-31", title: "Crash when opening a deleted record", closed: false },
]

// what someone is typing as a new issue's title
const typed = "Webhook retries flood our endpoint"

export const SimilarDemo = <M>(h: Html.H<M>) =>
	SimilarList(h, {
		items: mostAlike(typed, "", issues, { min: 0.2 }).map(({ id, score }) => {
			const issue = issues.find((i) => i.id === id)!
			return { id, key: id, title: issue.title, href: `#${id}`, score, closed: issue.closed }
		}),
	})

export const example = { title: "While an issue is written", description: "`mostAlike` ranks the records; the list shows each with how alike it is." }
