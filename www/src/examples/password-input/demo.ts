import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Redacted, Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { FormField } from "../../../../src/FormControls.ts"
import { localeSource } from "../../../../src/Locale.ts"
import { PasswordInput } from "../../../../src/PasswordInput.ts"
import { liveRegion, sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	form: { display: "grid", gap: space.lg, inlineSize: "min(100%, 24rem)" },
	saved: { margin: 0, fontSize: font.sm, color: color.success },
})

const Message = UiSchema.TaggedEnum({
	UpdatedPassword: { password: Schema.Redacted(Schema.String) },
	ToggledShown: {},
	Submitted: {},
})

export const NewPassword = Html.component({
	name: "NewPassword",
	model: Schema.Struct({ password: Schema.String, shown: Schema.Boolean, error: Schema.NullOr(Schema.String), saved: Schema.Boolean }),
	message: Message,
	reads: { locale: localeSource },
	// a password doesn't outlive the page
	restore: false,
}).make({
	init: () => ({ password: "", shown: false, error: null, saved: false }),
	update: {
		UpdatedPassword: ($, { password }) => $.evolve({ password: Redacted.value(password), error: null, saved: false }),
		ToggledShown: ($) => $.evolve({ shown: (shown) => !shown }),
		// sent hidden, so it isn't left on the screen
		Submitted: ($) => $.model.password.length < 8 ? $.evolve({ error: "Use at least 8 characters." }) : $.evolve({ password: "", shown: false, saved: true }),
	},
	view: (h, { password, shown, error, saved }) =>
		h.form.attrs({ novalidate: "", ...sx(styles.form) }).on("submit", Message.Submitted()).children(
			FormField(h, { id: "new-password", label: "New password", description: "8 or more characters.", required: true, ...(error === null ? {} : { error }) }, (field) =>
				PasswordInput(h, {
					field,
					value: password,
					shown,
					autocomplete: "new-password",
					onInput: (value) => Message.UpdatedPassword({ password: Redacted.make(value) }),
					onToggleShown: Message.ToggledShown(),
				})),
			Button(h, { tone: "primary", type: "submit" }).children("Save password"),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.saved) }).children(saved ? "Password saved." : null),
		),
})

export const example = { title: "A new password", description: "Press the eye to check what you typed.", uses: "button" }
