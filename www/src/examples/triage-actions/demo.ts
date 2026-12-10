import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { IsoDateTime } from "../../../../src/dates/DateMath.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space, weight } from "../../../../src/tokens.stylex.ts"
import { TriageActions } from "../../../../src/TriageActions.ts"
import { TriagePanel } from "../../../../src/TriageActions.core.ts"

// An issue waiting in triage: accept it with a comment, decline it with a reason, or snooze it.
// Shift+1, Shift+2, Shift+3 and H work from anywhere on the page.

const NOW: IsoDateTime = "2026-12-09T22:10"

const styles = stylex.create({
	header: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	title: { flexGrow: 1, minInlineSize: 0, margin: 0, fontSize: font.base, fontWeight: weight.medium, color: color.fg },
	id: { color: color.faint, fontWeight: weight.regular, marginInlineEnd: space.sm },
	result: { margin: 0, marginBlockStart: space.md, fontSize: font.sm, color: color.muted },
})

const Message = UiSchema.TaggedEnum({
	Opened: { panel: Schema.NullOr(TriagePanel) },
	Decided: { said: Schema.String },
	Snoozed: { until: Schema.NullOr(IsoDateTime) },
})

export const TriageIssue = Html.component({
	name: "TriageActionsExample",
	model: Schema.Struct({ open: Schema.NullOr(TriagePanel), said: Schema.String, until: Schema.NullOr(IsoDateTime) }),
	message: Message,
}).make({
	init: () => ({ open: null, said: "Waiting in triage", until: null }),
	update: {
		Opened: ($, { panel }) => $.evolve({ open: panel }),
		Decided: ($, { said }) => $.evolve({ said }),
		Snoozed: ($, { until }) => $.evolve({ until, said: until === null ? "Back in triage" : "Snoozed" }),
	},
	view: (h, { open, said, until }) =>
		h.div.children(
			h.div.attrs(sx(styles.header)).children(
				h.h3.attrs(sx(styles.title)).children(h.span.attrs(sx(styles.id)).children("LAB-148"), "Export drops the last row"),
				TriageActions(h, {
					key: "triage",
					props: { subject: "LAB-148", open, now: NOW, snoozedUntil: until },
					onEmit: {
						RequestedPanel: ({ panel }) => Message.Opened({ panel }),
						Accepted: ({ note }) => Message.Decided({ said: note === "" ? "Accepted" : `Accepted: “${note}”` }),
						Declined: ({ note }) => Message.Decided({ said: note === "" ? "Declined" : `Declined: “${note}”` }),
						RequestedDuplicate: () => Message.Decided({ said: "Your app opens its issue search here" }),
						MarkedDuplicate: ({ of }) => Message.Decided({ said: `Marked a duplicate of ${of}` }),
						Snoozed: ({ until: at }) => Message.Snoozed({ until: at }),
						Unsnoozed: () => Message.Snoozed({ until: null }),
					},
				}),
			),
			h.p.attrs({ role: "status", ...sx(styles.result) }).children(said),
		),
})

export const example = { title: "Triage an issue", uses: "snooze-picker" }
