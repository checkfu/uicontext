import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { SettingCard, type SettingSave } from "../../../../src/SettingCard.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "In an answer",
	description: "Asked to keep branches tidy, the agent shows the two settings that do it. Change one and it saves; the review rule fails, as a refused save does.",
	order: 1,
}

const Save = Schema.Union([Schema.TaggedStruct("Idle", {}), Schema.TaggedStruct("Saving", {}), Schema.TaggedStruct("Saved", {}), Schema.TaggedStruct("Failed", { reason: Schema.String })])

const Message = UiSchema.TaggedEnum({ Changed: { id: Schema.String, value: Schema.Union([Schema.Boolean, Schema.String]) }, Settled: { id: Schema.String, ok: Schema.Boolean }, Opened: {} })

// stands in for the server: the review rule is refused
class SaveSetting extends Command.Service<SaveSetting>()("example/SaveSetting", { args: { id: Schema.String }, success: Message }) {
	static readonly layer = this.toLayer(({ id }) => Effect.sleep("600 millis").pipe(Effect.as(Message.Settled({ id, ok: id !== "review" }))))
}

const styles = stylex.create({
	answer: { display: "grid", gap: space.md, maxWidth: "36rem" },
	text: { margin: 0, fontSize: font.base, color: color.fg },
	said: { margin: 0, fontSize: font.sm, color: color.muted },
})

const SettingCardsNoDeps = Html.component({
	name: "SettingCardExample",
	model: Schema.Struct({ cleanup: Schema.Boolean, review: Schema.String, saves: Schema.Record(Schema.String, Save), opened: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ cleanup: false, review: "one", saves: {}, opened: false }),
	update: {
		Changed: ($, { id, value }) => $.evolve({
			...(id === "cleanup" ? { cleanup: value === true } : { review: String(value) }),
			saves: (s) => ({ ...s, [id]: { _tag: "Saving" as const } }),
		}).run(SaveSetting.make({ id })),
		Settled: ($, { id, ok }) => $.evolve({
			...(ok || id !== "review" ? {} : { review: "one" }),
			saves: (s) => ({ ...s, [id]: ok ? { _tag: "Saved" as const } : { _tag: "Failed" as const, reason: "Two reviews needs a second maintainer on the repository." } }),
		}),
		Opened: ($) => $.evolve({ opened: true }),
	},
	view: (h, model) => h.div.attrs(sx(styles.answer)).children(
		h.p.attrs(sx(styles.text)).children("Two settings keep fieldwork/web tidy. Both apply to new pull requests:"),
		SettingCard(h, {
			key: "cleanup", title: "Delete branches after merge", description: "A merged pull request takes its branch with it.",
			control: { _tag: "Switch", on: model.cleanup }, save: (model.saves["cleanup"] ?? { _tag: "Idle" }) as SettingSave,
			onChange: (value) => Message.Changed({ id: "cleanup", value }), openSettings: Message.Opened(),
		}),
		SettingCard(h, {
			key: "review", title: "Reviews before merge", description: "How many people approve a pull request before it can merge.",
			control: { _tag: "Choice", value: model.review, options: [{ value: "none", label: "None" }, { value: "one", label: "One" }, { value: "two", label: "Two", description: "Needs two maintainers" }] },
			save: (model.saves["review"] ?? { _tag: "Idle" }) as SettingSave,
			onChange: (value) => Message.Changed({ id: "review", value }),
		}),
		SettingCard(h, {
			key: "billing", title: "Spend limit", description: "What agents may spend on this repository each month.",
			control: { _tag: "Choice", value: "200", options: [{ value: "200", label: "$200" }] }, locked: "Only owners change this.",
			onChange: (value) => Message.Changed({ id: "billing", value }),
		}),
		h.p.attrs({ role: "status", ...sx(styles.said) }).children(model.opened ? "Opened the repository's settings." : null),
	),
})

export const SettingCards = SettingCardsNoDeps.pipe(Component.provide(SaveSetting.layer))
