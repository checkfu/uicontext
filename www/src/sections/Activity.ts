import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { Activity, ActivityEntry } from "../../../src/kit/Activity.ts"
import type { Actor } from "../../../src/domain/Actor.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"
import { statusOptions } from "./List.ts"

// K-ACTIVITY: an issue's history with people, an agent acting for a person, a rule, and restorable
// versions. "Add a change" appends one, as a live stream would.

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const triage: Actor = { id: "triage", name: "Triage Intelligence", kind: "agent", href: "#run-41" }
const rule: Actor = { id: "rule", name: "Weekly triage", kind: "routine" }
const status = (value: string) => {
	const option = statusOptions.find((o) => o.value === value)!
	return { label: option.label, glyph: option.glyph }
}

const entries: ReadonlyArray<ActivityEntry> = [
	{ id: "e1", actor: ada, action: "created the issue", at: "2026-11-27T09:12:00Z" },
	{ id: "e2", actor: ada, action: "set the priority to", to: { label: "High" }, at: "2026-11-27T09:13:00Z" },
	{
		id: "e3",
		actor: triage,
		onBehalfOf: ada,
		via: "team chat",
		action: "added the label",
		to: { label: "Bug" },
		detail: "Similar to ENG-2 and ENG-9: both mention the export dropping rows.",
		at: "2026-11-28T14:02:00Z",
	},
	{
		id: "e4",
		actor: rule,
		action: "changed the status",
		from: status("backlog"),
		to: status("todo"),
		at: "2026-11-29T07:00:00Z",
	},
	{
		id: "e5",
		actor: ada,
		action: "edited the description",
		restore: "Restore this version",
		at: "2026-11-29T10:41:00Z",
	},
]

const Message = UiSchema.TaggedEnum({ ClickedAddChange: {}, RequestedRestoreSection: { entry: Schema.String } })

export const ActivitySection = Html.component({
	name: "ActivitySection",
	model: Schema.Struct({ entries: Schema.Array(ActivityEntry), said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ entries, said: "" }),
	update: {
		ClickedAddChange: ($) =>
			$.evolve({
				entries: (all) => [
					...all,
					{
						id: `e${all.length + 1}`,
						actor: ada,
						action: "changed the status",
						from: status("todo"),
						to: status("doing"),
						at: "2026-11-29T11:58:00Z",
					},
				],
			}),
		RequestedRestoreSection: ($, { entry }) => $.evolve({ said: `Requested: restore ${entry}` }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Activity",
			children: [
				h.div.attrs(sx(gallery.column)).children(
					Activity(h, {
						props: {
							label: "Activity",
							agentId: "gallery-activity",
							entries: model.entries,
							now: "2026-11-29T12:00:00Z",
						},
						onEmit: { RequestedRestore: ({ entry }) => Message.RequestedRestoreSection({ entry }) },
					}),
				),
				h.div
					.attrs(sx(gallery.row))
					.children(
						h.button.attrs({ type: "button" }).on("click", Message.ClickedAddChange()).children("Add a change"),
						model.said !== "" && h.span.attrs(sx(gallery.note)).children(model.said),
					),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
