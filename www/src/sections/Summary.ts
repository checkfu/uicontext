import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import type { Citation } from "../../../src/kit/Cite.ts"
import { Summary, SummaryStatus } from "../../../src/kit/Summary.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

// A discussion summary that went out of date, an answer being searched for, one with nothing to
// say, and one that failed.

const sources: ReadonlyArray<Citation> = [
	{
		id: "c1",
		label: "1",
		title: "Ana's comment",
		source: "ENG-142",
		kind: "comment",
		href: "#c1",
		snippet: "EU cards fail at the 3-D Secure step.",
	},
	{ id: "c2", label: "2", title: "Ben's comment", source: "ENG-142", kind: "comment", href: "#c2" },
	{ id: "c3", label: "3", title: "Deploy log, 14:02", source: "#deploys", kind: "message", href: "#c3" },
]

const text =
	"Checkout fails for cards issued in the EU since Tuesday's deploy [1][3]. The cause is the new 3-D Secure redirect, which drops the session cookie. Ben has a fix in review and wants a second reviewer before it ships [2]."

const Message = UiSchema.TaggedEnum({ Requested: {}, Stopped: {}, Done: {} })

const silent = {
	RequestedGenerate: () => undefined,
	RequestedRegenerate: () => undefined,
	RequestedStop: () => undefined,
	OpenedSource: () => undefined,
}

export const SummarySection = Html.component({
	name: "SummarySection",
	model: Schema.Struct({ status: SummaryStatus }),
	message: Message,
}).make({
	init: () => ({ status: "succeeded" as const }),
	update: {
		Requested: ($) => $.evolve({ status: "streaming" }),
		Stopped: ($) => $.evolve({ status: "stopped" }),
		Done: ($) => $.evolve({ status: "succeeded" }),
	},
	view: (h, model) =>
		Section(h, {
			title: "AI summary",
			children: [
				h.div.attrs(sx(gallery.column)).children(
					Summary(h, {
						key: "discussion",
						props: {
							id: "gallery-summary",
							title: "Discussion summary",
							status: model.status,
							text: model.status === "streaming" ? text.slice(0, 90) : text,
							sources,
							stale: model.status === "succeeded",
							staleReason: "Two comments since it was written",
							generatedAt: "2026-03-12T07:00:00Z",
							now: "2026-03-12T09:00:00Z",
							usage: "Uses 1 credit",
						},
						onEmit: {
							...silent,
							RequestedRegenerate: () => Message.Requested(),
							RequestedStop: () => Message.Stopped(),
						},
					}),
					Summary(h, {
						key: "searching",
						props: {
							id: "gallery-answer",
							title: "Answer",
							status: "waiting",
							text: "",
							sources: [],
							waitingLabel: "Searching your pages…",
						},
						onEmit: silent,
					}),
					Summary(h, {
						key: "empty",
						props: {
							id: "gallery-empty",
							title: "Answer",
							status: "empty",
							text: "",
							sources: [],
							notice: "No answer in the pages you can see. Try other words.",
						},
						onEmit: silent,
					}),
					Summary(h, {
						key: "failed",
						props: {
							id: "gallery-failed",
							title: "Meeting summary",
							status: "failed",
							text: "",
							sources: [],
							notice: "The transcript was too short to summarize.",
						},
						onEmit: silent,
					}),
					h.div
						.attrs(sx(gallery.row))
						.children(h.button.attrs({ type: "button" }).on("click", Message.Done()).children("Reset")),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
