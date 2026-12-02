import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../src/Button.ts"
import { Empty, ErrorBanner, type RejectionCopy, Skeleton } from "../../../src/kit/States.ts"
import { sx } from "../../../src/Sx.ts"
import { color, radius, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

// Loading, empty and error: skeletons in three shapes, a purposeful empty state, and a banner that
// reads each typed rejection from the app's table.

const copy = {
	NotAnAdministrator: { sentence: "Only admins can change spend limits.", nextStep: "Ask an admin to raise it." },
	ConnectionExpired: {
		sentence: "Your calendar connection expired.",
		nextStep: "Reconnect it to keep syncing. Nothing was lost.",
		action: "Reconnect",
		tone: "warning",
	},
	SpendLimitReached: {
		sentence: "This workspace reached its monthly spend limit.",
		nextStep: "Work already running finishes. New sessions start again on the 1st.",
		action: "Raise the limit",
		href: "#usage",
		tone: "warning",
	},
	SessionPaused: { sentence: "This session is paused.", nextStep: "Resume it to keep going.", tone: "info" },
	IssueNotInTriage: { sentence: "Already handled by someone else.", quiet: true },
} satisfies Record<string, RejectionCopy>

/** What the picker above the banner calls each rejection, in plain words. */
const rejectionNames: ReadonlyArray<readonly [tag: string, name: string]> = [
	["ConnectionExpired", "Connection expired"],
	["NotAnAdministrator", "Not an admin"],
	["SpendLimitReached", "Spend limit reached"],
	["SessionPaused", "Session paused"],
	["IssueNotInTriage", "Already handled (quiet)"],
	["SomethingUnmapped", "Unexpected error"],
]

const Message = UiSchema.TaggedEnum({
	ChoseRejection: { rejection: Schema.String },
	DismissedBanner: {},
	ActedOnBanner: { rejection: Schema.String },
})

const styles = stylex.create({
	frame: {
		padding: space.lg,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "dashed",
		borderColor: color.line,
	},
	select: {
		height: 28,
		paddingInline: space.sm,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		color: color.fg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		fontFamily: "inherit",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
})

export const StatesSection = Html.component({
	name: "StatesSection",
	model: Schema.Struct({ rejection: Schema.NullOr(Schema.String), acted: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ rejection: "ConnectionExpired", acted: null }),
	update: {
		ChoseRejection: ($, { rejection }) => $.evolve({ rejection: rejection === "" ? null : rejection, acted: null }),
		DismissedBanner: ($) => $.evolve({ rejection: null }),
		ActedOnBanner: ($, { rejection }) => $.evolve({ acted: rejection }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Loading, empty, error",
			children: [
				h.div.attrs(sx(gallery.row)).children(
					h.label.attrs(sx(gallery.note)).children(
						"Error ",
						h.select
							.attrs(sx(styles.select))
							.value(model.rejection ?? "")
							.on("change", ({ value }) => Message.ChoseRejection({ rejection: value }))
							.children(
								h.option.attrs({ value: "" }).children("None"),
								...rejectionNames.map(([tag, name]) => h.option.attrs({ value: tag }).children(name)),
							),
					),
					model.acted !== null && h.span.attrs({ role: "status", ...sx(gallery.note) }).children("The app would take the next step now."),
				),
				h.div.attrs(sx(gallery.column)).children(
					ErrorBanner(h, {
						props: { agentId: "gallery-error", rejection: model.rejection, copy, dismissible: true },
						onEmit: {
							RequestedAction: ({ rejection }) => Message.ActedOnBanner({ rejection }),
							RequestedDismiss: () => Message.DismissedBanner(),
						},
					}),
					h.div.attrs(sx(styles.frame)).children(Skeleton(h, { label: "Loading issues", shape: "rows", count: 3 })),
					h.div.attrs(sx(styles.frame)).children(Skeleton(h, { label: "Loading the summary", count: 4 })),
					h.div.attrs(sx(styles.frame)).children(Skeleton(h, { label: "Loading the chart", shape: "block" })),
					h.div.attrs(sx(styles.frame)).children(
						Empty(h, {
							icon: "◇",
							title: "No connectors yet",
							hint: "Connected apps show here. Agents use only the ones you connect.",
							actions: [Button(h, { tone: "accent" }).children("Browse connectors")],
						}),
					),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
