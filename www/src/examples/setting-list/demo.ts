import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { accepted, pending, refused } from "../../../../src/domain/Outcome.ts"
import { SettingItem, SettingList } from "../../../../src/SettingList.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ frame: { inlineSize: "min(100%, 40rem)" } })

const Message = UiSchema.TaggedEnum({
	Switched: { id: Schema.String, on: Schema.Boolean },
	Picked: { id: Schema.String, value: Schema.String },
	Answered: { id: Schema.String, ok: Schema.Boolean },
})

// Stands in for the server: each change saves on its own. Public sharing is refused here, to show a refusal.
const SaveSetting = Command.make("Notifications.Save", { args: { id: Schema.String } }, ({ id }) =>
	Effect.sleep("500 millis").pipe(Effect.as(Message.Answered({ id, ok: id !== "public" }))))

const seed: ReadonlyArray<SettingItem> = [
	{ id: "failures", label: "Run failures", description: "Email me when a workflow run fails.", on: true, whenOff: "You won’t hear about failures until you open run history." },
	{ id: "digest", label: "Weekly summary", description: "Runs, tasks used and what failed, every Monday.", on: false },
	{ id: "channel", label: "Where alerts go", description: "Team Chat channel for alerts everyone should see.", options: [{ value: "#ops", label: "#ops" }, { value: "#automation", label: "#automation" }, { value: "none", label: "Nowhere" }], value: "#ops" },
	{ id: "public", label: "Public run links", description: "Anyone with the link can see a run’s steps.", on: false },
	{ id: "sso", label: "Require single sign-on", description: "Members sign in through your identity provider.", on: true, readOnly: "Only the Owner can change this." },
]

export const InstantSettings = Html.component({
	name: "InstantSettings",
	model: Schema.Struct({ items: Schema.Array(SettingItem), was: Schema.Record(Schema.String, SettingItem) }),
	message: Message,
}).make({
	init: () => ({ items: seed, was: {} }),
	update: {
		// optimistic: the row changes at once, and goes back if the server refuses
		Switched: ($, { id, on }) => {
			const before = $.model.items.find((i) => i.id === id)
			return $.evolve({
				items: (items) => items.map((i) => (i.id === id ? { ...i, on, outcome: pending(id) } : i)),
				was: (w) => (before === undefined ? w : { ...w, [id]: before }),
			}).run(SaveSetting.make({ id }))
		},
		Picked: ($, { id, value }) => {
			const before = $.model.items.find((i) => i.id === id)
			return $.evolve({
				items: (items) => items.map((i) => (i.id === id ? { ...i, value, outcome: pending(id) } : i)),
				was: (w) => (before === undefined ? w : { ...w, [id]: before }),
			}).run(SaveSetting.make({ id }))
		},
		Answered: ($, { id, ok }) =>
			$.evolve({
				items: (items) =>
					items.map((i) => {
						if (i.id !== id) return i
						const before = $.model.was[id] ?? i
						return ok ? { ...i, outcome: accepted(id) } : { ...before, outcome: refused(id, "Your plan doesn’t include public links. Nothing changed.") }
					}),
			}),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			SettingList(h, {
				props: { label: "Notifications", agentId: "settings-instant", items: model.items },
				onEmit: {
					RequestedSwitch: ({ id, on }) => Message.Switched({ id, on }),
					RequestedOpen: () => undefined, RequestedChoice: ({ id, value }) => Message.Picked({ id, value }),
				},
			}),
		),
})

export const example = {
	title: "Changes that apply at once",
	description: "Each row saves as it changes: it shows the change at once, marks the row busy, and goes back with the reason if the server refuses.",
}
