import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { FormField } from "../../../../src/FormControls.ts"
import { PhoneInput } from "../../../../src/PhoneInput.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space, family } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	form: { display: "grid", gap: space.lg, inlineSize: "min(100%, 24rem)" },
	note: { margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	value: { fontFamily: family.mono, color: color.fg },
})

const Message = UiSchema.TaggedEnum({
	ChangedPhone: { value: Schema.String, valid: Schema.Boolean },
	Submitted: {},
})

// two-step sign-in asks for a mobile number: type it as written at home, or paste it with its code
export const MobileNumber = Html.component({
	name: "MobileNumber",
	model: Schema.Struct({ value: Schema.String, valid: Schema.Boolean, tried: Schema.Boolean, sent: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ value: "", valid: false, tried: false, sent: false }),
	update: {
		ChangedPhone: ($, { value, valid }) => $.evolve({ value, valid, sent: false }),
		Submitted: ($) => $.evolve({ tried: true, sent: $.model.valid }),
	},
	view: (h, model) => {
		const error = model.tried && !model.valid ? (model.value === "" ? "Enter a mobile number." : "That number is too short or too long for its country.") : undefined
		return h.form.attrs({ novalidate: "", ...sx(styles.form) }).on("submit", Message.Submitted()).children(
			FormField(h, { id: "mobile", label: "Mobile number", description: "We'll text a code to it when you sign in.", required: true, ...(error === undefined ? {} : { error }) }, (field) =>
				PhoneInput(h, {
					key: "mobile",
					props: { field, value: model.value, country: "GB" },
					onEmit: { RequestedChange: ({ value, valid }) => Message.ChangedPhone({ value, valid }) },
				})),
			Button(h, { tone: "primary", type: "submit" }).children("Send code"),
			h.p.attrs({ role: "status", ...sx(styles.note) }).children(
				model.sent ? "Code sent to " : "Saved as ",
				h.span.attrs(sx(styles.value)).children(model.value === "" ? "—" : model.value),
			),
		)
	},
})

export const example = { uses: "button", title: "A mobile number for sign-in", description: "Try 07700 900123, or paste +1 415 555 0142: the code picks the country." }
