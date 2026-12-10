import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { buttonStyle } from "../../../../src/Button.ts"
import { SignaturePad } from "../../../../src/SignaturePad.ts"
import { sx, liveRegion } from "../../../../src/Sx.ts"
import { color, font, leading, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	form: { display: "grid", gap: space.lg, inlineSize: "min(100%, 34rem)" },
	terms: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted },
	submit: { justifySelf: "start" },
	done: { margin: 0, fontSize: font.sm, color: color.success },
})

const Message = UiSchema.TaggedEnum({ Signed: { path: Schema.String, text: Schema.String }, Submitted: {} })

// the last step of a contract: sign, or type your name, then agree
export const SignContract = Html.component({
	name: "SignContract",
	model: Schema.Struct({ path: Schema.String, text: Schema.String, tried: Schema.Boolean, sent: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ path: "", text: "", tried: false, sent: false }),
	update: {
		Signed: ($, { path, text }) => $.evolve({ path, text, sent: false }),
		Submitted: ($) => $.evolve({ tried: true, sent: $.model.path !== "" || $.model.text !== "" }),
	},
	view: (h, model) =>
		h.form.attrs(sx(styles.form)).on("submit", Message.Submitted(), { preventDefault: true }).children(
			h.p.attrs(sx(styles.terms)).children("Master services agreement between Northwind Ltd and Checkout Studio, effective 1 January 2027."),
			SignaturePad(h, {
				key: "sign",
				props: { label: "Your signature", name: "Ada Okafor, Head of Product", hint: "By signing you agree to the terms above.", invalid: model.tried && model.path === "" && model.text === "" },
				onEmit: { Changed: ({ path, text }) => Message.Signed({ path, text }) },
			}),
			h.button.attrs({ type: "submit", ...sx(...buttonStyle({ tone: "primary" }), styles.submit) }).children("Sign agreement"),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.done) }).children(model.sent ? "Signed. A copy is on its way to your email." : null),
		),
})

export const example = { title: "Sign a contract", uses: "toggle" }
