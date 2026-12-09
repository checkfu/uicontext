import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import type { Html } from "effect/ui/html"
import { mostAlike, settledText } from "../../../../src/domain/Similarity.ts"
import { SimilarList } from "../../../../src/SimilarList.ts"

const Message = UiSchema.TaggedEnum({ MarkedDuplicate: { of: Schema.String } })

interface Issue { readonly id: string; readonly title: string }

// on an issue's page: the others that read like it, each with Mark as duplicate
export const LikelyDuplicates = (h: Html.H<typeof Message.Type>, issue: Issue, others: ReadonlyArray<Issue>) =>
	SimilarList(h, {
		items: mostAlike(settledText(issue.title), "", others).map(({ id, score }) => ({ id, key: id, title: others.find((o) => o.id === id)!.title, href: `/issues/${id}`, score })),
		onMark: (of) => Message.MarkedDuplicate({ of }),
	})
