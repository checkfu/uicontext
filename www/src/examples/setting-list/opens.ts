import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { buttonStyle } from "../../../../src/Button.ts"
import { only } from "../../../../src/Emit.ts"
import { SettingItem, SettingList } from "../../../../src/SettingList.ts"
import { hoursSummary, WeeklyHours, WeeklyHoursValue } from "../../../../src/WeeklyHours.ts"
import { localeSource } from "../../../../src/locale/key.ts"
import { sx } from "../../../../src/Sx.ts"
import { font, space, weight } from "../../../../src/tokens.stylex.ts"

// Rows that open their own page: each says what's set there and whether it works, with a ›. Pressing
// one asks with RequestedOpen; here the app swaps in that page, with a way back.

const styles = stylex.create({
	frame: { display: "flex", flexDirection: "column", gap: space.md, inlineSize: "min(100%, 40rem)" },
	title: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold },
	back: { alignSelf: "flex-start" },
})

const channels: ReadonlyArray<SettingItem> = [
	{ id: "chat", label: "Team chat", description: "Alerts everyone on the team should see.", opens: true, summary: "#eng-alerts", status: "on" },
	{ id: "email", label: "Email", description: "A message for each failed run.", opens: true, summary: "Not set up", status: "off" },
	{ id: "webhook", label: "Webhook", description: "Posts each run's result to your endpoint.", opens: true, summary: "3 failed deliveries", status: "attention" },
]

const pages: Record<string, ReadonlyArray<SettingItem>> = {
	chat: [
		{ id: "failures", label: "Run failures", description: "Post when a run fails.", on: true },
		{ id: "recoveries", label: "Recoveries", description: "Post when a failing workflow passes again.", on: false },
	],
}

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String }, Closed: {}, Switched: { id: Schema.String, on: Schema.Boolean }, ChangedHours: { hours: WeeklyHoursValue } })

export const NotificationChannels = Html.component({
	name: "NotificationChannels",
	model: Schema.Struct({ open: Schema.NullOr(Schema.String), items: Schema.Record(Schema.String, Schema.Array(SettingItem)), hours: WeeklyHoursValue }),
	message: Message,
	reads: { locale: localeSource },
}).make({
	init: () => ({ open: null, items: pages, hours: { days: [1, 2, 3, 4, 5], from: "09:00", to: "18:00" } }),
	update: {
		Opened: ($, { id }) => $.evolve({ open: id }),
		Closed: ($) => $.evolve({ open: null }),
		Switched: ($, { id, on }) =>
			$.evolve({ items: (all) => Object.fromEntries(Object.entries(all).map(([page, rows]) => [page, rows.map((r) => (r.id === id ? { ...r, on } : r))])) }),
		ChangedHours: ($, { hours }) => $.evolve({ hours }),
	},
	view: (h, { open, items, hours }) => {
		// the schedule row's summary comes from the hours its page sets
		const rows = [...channels, { id: "schedule", label: "Delivery schedule", description: "Alerts outside these hours wait for the next one.", opens: true, summary: hoursSummary(h, hours) }]
		const channel = rows.find((c) => c.id === open)
		if (channel === undefined) {
			return h.div.attrs(sx(styles.frame)).children(
				SettingList(h, { props: { label: "Where alerts go", items: rows }, onEmit: only({ RequestedOpen: ({ id }) => Message.Opened({ id }) }) }),
			)
		}
		return h.div.attrs(sx(styles.frame)).children(
			h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), styles.back) }).on("click", Message.Closed()).children("‹ Where alerts go"),
			h.h3.attrs(sx(styles.title)).children(channel.label),
			channel.id === "schedule"
				? WeeklyHours(h, { label: "Deliver alerts on", hideLabel: true, value: hours, onChange: (next) => Message.ChangedHours({ hours: next }) })
				: SettingList(h, {
						props: { label: channel.label, items: items[channel.id] ?? [], ...(items[channel.id] === undefined ? { readOnly: "Set this channel up first." } : {}) },
						onEmit: only({ RequestedSwitch: ({ id, on }) => Message.Switched({ id, on }) }),
					}),
		)
	},
})

export const example = {
	title: "Rows that open a page",
	description: "An opening row shows what's set on its page, with a status dot and a ›. A press asks with RequestedOpen, and the app shows that page with a way back.",
	order: 2,
	stage: "fill",
	uses: "button weekly-hours",
}
