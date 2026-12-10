import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { SettingCard } from "../../../../src/SettingCard.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle } from "../_shared/worst-data.ts"

export const example = {
	title: "Worst case",
	description: "A long title and a German option, a long refusal, saving under way, and a value the options don't list.",
}

const Message = UiSchema.TaggedEnum({ Changed: { value: Schema.Union([Schema.Boolean, Schema.String]) } })

const styles = stylex.create({ rows: { display: "grid", gap: space.md, minWidth: 0 } })

export const Worst = Html.component({ name: "SettingCardWorst", model: Schema.Struct({}), message: Message }).make({
	init: () => ({}),
	update: { Changed: ($) => $.model },
	view: (h) => h.div.attrs(sx(styles.rows)).children(
		SettingCard(h, {
			key: "long", title: longTitle, description: `${germanLabel} ${germanLabel}`,
			control: { _tag: "Choice", value: "de", options: [{ value: "de", label: germanLabel }, { value: "en", label: "English" }] },
			save: { _tag: "Failed", reason: "The repository's owners turned this off for every branch, so it can't change here; ask one of them or change it in the organization's settings." },
			onChange: (value) => Message.Changed({ value }),
		}),
		SettingCard(h, { key: "saving", title: "Run checks on drafts", control: { _tag: "Switch", on: true }, save: { _tag: "Saving" }, onChange: (value) => Message.Changed({ value }) }),
		SettingCard(h, { key: "unknown", title: "Merge method", control: { _tag: "Choice", value: "rebase-merge", options: [{ value: "squash", label: "Squash" }] }, onChange: (value) => Message.Changed({ value }) }),
	),
})
