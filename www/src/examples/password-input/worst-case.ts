import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { FormField } from "../../../../src/FormControls.ts"
import { localeSource } from "../../../../src/Locale.ts"
import { PasswordInput } from "../../../../src/PasswordInput.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({ column: { display: "grid", gap: space.lg, inlineSize: "min(100%, 240px)" } })

const Message = UiSchema.TaggedEnum({ Updated: { key: Schema.String, value: Schema.String }, ToggledShown: {} })

const cases = [
	{ key: "long", dir: "ltr", label: "A passphrase longer than its field", value: "correct-horse-battery-staple-".repeat(6), disabled: false },
	{ key: "rtl", dir: "rtl", label: "كلمة المرور", value: "كلمة-سر-طويلة", disabled: false },
	{ key: "disabled", dir: "ltr", label: "Managed by your organization", value: "hidden", disabled: true },
]

// a narrow column, all shown: a 174-character passphrase, Arabic with the button at its left, one that can't change
export const PasswordInputWorstCase = Html.component({
	name: "PasswordInputWorstCase",
	model: Schema.Struct({ values: Schema.Record(Schema.String, Schema.String), shown: Schema.Boolean }),
	message: Message,
	reads: { locale: localeSource },
}).make({
	init: () => ({ values: Object.fromEntries(cases.map((c) => [c.key, c.value])), shown: true }),
	update: {
		Updated: ($, { key, value }) => $.evolve({ values: { ...$.model.values, [key]: value } }),
		ToggledShown: ($) => $.evolve({ shown: (shown) => !shown }),
	},
	view: (h, { values, shown }) =>
		h.div.attrs(sx(styles.column)).children(
			cases.map(({ key, dir, label, disabled }) =>
				h.div.key(key).attr("dir", dir).children(
					FormField(h, { id: `worst-${key}`, label }, (field) =>
						PasswordInput(h, { field, value: values[key] ?? "", shown, disabled, autocomplete: "current-password", onInput: (value) => Message.Updated({ key, value }), onToggleShown: Message.ToggledShown() })),
				)),
		),
})

export const example = { title: "Worst case" }
