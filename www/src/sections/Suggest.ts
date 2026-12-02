import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { Suggest, SuggestStatus } from "../../../src/kit/Suggest.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

// Suggestions beside properties, an auto-applied value, and an offer card.

const Message = UiSchema.TaggedEnum({
	AcceptedAssignee: {},
	DismissedAssignee: {},
	UndidProject: {},
	AnsweredOffer: { status: SuggestStatus },
	ClickedReset: {},
})

const silent = {
	RequestedUndo: () => undefined,
	OpenedWhy: () => undefined,
	RequestedAction: () => undefined,
}

export const SuggestSection = Html.component({
	name: "SuggestSection",
	model: Schema.Struct({ assignee: SuggestStatus, project: SuggestStatus, offer: SuggestStatus }),
	message: Message,
}).make({
	init: () => ({ assignee: "pending", project: "auto-applied", offer: "pending" }),
	update: {
		AcceptedAssignee: ($) => $.evolve({ assignee: "accepted" }),
		DismissedAssignee: ($) => $.evolve({ assignee: "dismissed" }),
		UndidProject: ($) => $.evolve({ project: "dismissed" }),
		AnsweredOffer: ($, { status }) => $.evolve({ offer: status }),
		ClickedReset: ($) => $.evolve({ assignee: "pending", project: "auto-applied", offer: "pending" }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Suggestion",
			children: [
				h.div.attrs(sx(gallery.column)).children(
					h.div.attrs(sx(gallery.row)).children(
						h.span.attrs(sx(gallery.label)).children("Assignee"),
						Suggest(h, {
							key: "assignee",
							props: {
								id: "gallery-assignee",
								field: "Assignee",
								value: {
									value: "u1",
									label: "Ana Ruiz",
									glyph: { _tag: "Person", id: "u1", name: "Ana Ruiz", agent: false },
								},
								alternatives: [{ value: "u2", label: "Ben Ito" }],
								status: model.assignee,
								reason: "Ana fixed the last three billing bugs and owns the invoices module.",
								source: "Triage assistant",
							},
							onEmit: {
								...silent,
								RequestedAccept: () => Message.AcceptedAssignee(),
								RequestedDismiss: () => Message.DismissedAssignee(),
							},
						}),
					),
					h.div.attrs(sx(gallery.row)).children(
						h.span.attrs(sx(gallery.label)).children("Project"),
						Suggest(h, {
							key: "project",
							props: {
								id: "gallery-project",
								field: "Project",
								value: { value: "p1", label: "Billing revamp" },
								status: model.project,
								source: "Triage assistant",
								reason: "Similar issues were filed under this project.",
							},
							onEmit: {
								...silent,
								RequestedAccept: () => undefined,
								RequestedDismiss: () => undefined,
								RequestedUndo: () => Message.UndidProject(),
							},
						}),
					),
					h.div.attrs(sx(gallery.row)).children(
						h.span.attrs(sx(gallery.label)).children("Labels"),
						Suggest(h, {
							key: "labels",
							props: { id: "gallery-labels", field: "Labels", value: { value: "", label: "" }, status: "processing" },
							onEmit: { ...silent, RequestedAccept: () => undefined, RequestedDismiss: () => undefined },
						}),
					),
					Suggest(h, {
						key: "offer",
						props: {
							id: "gallery-offer",
							layout: "card",
							title: "Want me to look into this?",
							field: "Offer",
							value: { value: "yes", label: "Look into it" },
							status: model.offer,
							source: "Agent",
							reason: "Three people reported the same checkout error in the last hour.",
							acceptLabel: "Yes, do it",
							dismissLabel: "No thanks",
							actions: [{ id: "mute", label: "Don't suggest in this channel" }],
						},
						onEmit: {
							...silent,
							RequestedAccept: () => Message.AnsweredOffer({ status: "accepted" }),
							RequestedDismiss: () => Message.AnsweredOffer({ status: "dismissed" }),
						},
						slots: { detail: h.p.attrs(sx(gallery.note)).children("I'd check the payment logs and the last deploy.") },
					}),
					h.div
						.attrs(sx(gallery.row))
						.children(h.button.attrs({ type: "button" }).on("click", Message.ClickedReset()).children("Reset")),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
