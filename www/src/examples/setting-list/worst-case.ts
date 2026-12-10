import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { pending, refused } from "../../../../src/domain/Outcome.ts"
import { SettingItem, SettingList } from "../../../../src/SettingList.ts"
import { sx } from "../../../../src/Sx.ts"
import { germanLabel, longEmail, longTitle } from "../_shared/worst-data.ts"

const styles = stylex.create({ frame: { inlineSize: "min(100%, 360px)" } })

// one long German word, a label that wraps, an address with nowhere to break, a long choice, a
// one-letter label with nothing under it, emoji, Chinese and Arabic, a row saving, a row refused and
// a row only an owner can change
const seed: ReadonlyArray<SettingItem> = [
	{ id: "german", label: germanLabel, description: "Senden Sie mir eine E-Mail, wenn ein Workflow-Lauf fehlschlägt.", on: true, whenOff: "Sie erfahren erst von Fehlern, wenn Sie den Verlauf öffnen." },
	{ id: "long", label: longTitle, description: `Copies go to ${longEmail}.`, on: false },
	{
		id: "channel",
		label: "Where alerts go",
		options: [
			{ value: "long", label: "#northwind-industries-holdings-procurement-escalations" },
			{ value: "emoji", label: "#🔥-incidents" },
			{ value: "cjk", label: "#运维告警" },
			{ value: "none", label: "Nowhere" },
		],
		value: "long",
	},
	{ id: "x", label: "X", on: false },
	{ id: "saving", label: "🎉 Celebrate shipped work", on: true, outcome: pending("saving") },
	{ id: "refused", label: "Public run links", description: "Anyone with the link can see a run’s steps.", on: false, outcome: refused("refused", "Your plan doesn’t include public links, and an owner at Northwind Industries Holdings turned them off for every workspace. Nothing changed.") },
	{ id: "rtl", label: "الإشعارات الأسبوعية", description: "ملخص كل يوم اثنين.", on: true },
	{ id: "sso", label: "Require single sign-on", on: true, readOnly: "Only the Owner, Aleksandra Wiśniewska-Kowalczyk, can change this, from the identity provider’s settings." },
]

const Message = UiSchema.TaggedEnum({
	Switched: { id: Schema.String, on: Schema.Boolean },
	Picked: { id: Schema.String, value: Schema.String },
})

export const SettingListWorstCase = Html.component({
	name: "SettingListWorstCase",
	model: Schema.Struct({ items: Schema.Array(SettingItem) }),
	message: Message,
}).make({
	init: () => ({ items: seed }),
	update: {
		Switched: ($, { id, on }) => $.evolve({ items: (items) => items.map((i) => (i.id === id ? { ...i, on } : i)) }),
		Picked: ($, { id, value }) => $.evolve({ items: (items) => items.map((i) => (i.id === id ? { ...i, value } : i)) }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			SettingList(h, {
				props: { label: germanLabel, agentId: "settings-worst", items: model.items },
				onEmit: {
					RequestedSwitch: ({ id, on }) => Message.Switched({ id, on }),
					RequestedOpen: () => undefined, RequestedChoice: ({ id, value }) => Message.Picked({ id, value }),
				},
			}),
		),
})

export const example = { title: "Worst case" }
