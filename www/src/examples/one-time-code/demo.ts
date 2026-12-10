import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Redacted, Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { OneTimeCode } from "../../../../src/OneTimeCode.ts"
import { sx, liveRegion } from "../../../../src/Sx.ts"
import { color, corner, font, space, tracking } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	card: {
		display: "grid",
		gap: space.xl,
		inlineSize: "min(100%, 24rem)",
		padding: space.xxl,
		// room for six 44px boxes on a phone
		paddingInline: { default: space.xxl, "@media (pointer: coarse)": space.lg },
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	title: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: tracking.title, color: color.fg },
	text: { margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	done: { margin: 0, fontSize: font.sm, color: color.success },
	resend: { justifySelf: "start" },
})

const Message = UiSchema.TaggedEnum({
	UpdatedCode: { code: Schema.Redacted(Schema.String) },
	EnteredCode: { code: Schema.Redacted(Schema.String) },
	SucceededCheckCode: {},
	FailedCheckCode: { reason: Schema.String },
	ClickedResend: {},
})

// stands in for the server: 424242 is the code it sent
const CheckCode = Command.make("Example.CheckCode", { args: { code: Schema.Redacted(Schema.String) } }, ({ code }) =>
	Effect.sleep("600 millis").pipe(
		Effect.as(Redacted.value(code) === "424242" ? Message.SucceededCheckCode() : Message.FailedCheckCode({ reason: "That code isn't right. Check the latest email, or send a new one." })),
	))

export const VerifyEmail = Html.component({
	name: "VerifyEmail",
	model: Schema.Struct({
		code: Schema.Redacted(Schema.String),
		state: Schema.Literals(["typing", "checking", "verified"]),
		error: Schema.NullOr(Schema.String),
	}),
	message: Message,
}).make({
	init: () => ({ code: Redacted.make(""), state: "typing", error: null }),
	update: {
		// typing again clears the last error
		UpdatedCode: ($, { code }) => $.evolve({ code, error: null }),
		EnteredCode: ($, { code }) => $.evolve({ state: "checking" }).run(CheckCode.make({ code })),
		SucceededCheckCode: ($) => $.evolve({ state: "verified" }),
		// a wrong code clears the boxes so the next one goes straight in
		FailedCheckCode: ($, { reason }) => $.evolve({ state: "typing", error: reason, code: Redacted.make("") }),
		ClickedResend: ($) => $.evolve({ code: Redacted.make(""), error: null, state: "typing" }),
	},
	view: (h, { code, state, error }) =>
		h.div.attrs(sx(styles.card)).children(
			h.h2.attrs(sx(styles.title)).children("Check your email"),
			h.p.attrs(sx(styles.text)).children("We sent a 6-digit code to ada@northwind.example. It expires in 10 minutes."),
			OneTimeCode(h, {
				label: "Verification code",
				hideLabel: true,
				value: code,
				readOnly: state !== "typing",
				...(error === null ? {} : { error }),
				...(state === "checking" ? { hint: "Checking…" } : {}),
				onChange: (next) => Message.UpdatedCode({ code: next }),
				onComplete: (next) => Message.EnteredCode({ code: next }),
			}),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.done) }).children(state === "verified" ? "Email verified." : null),
			!(state === "verified") && Button(h, { emphasis: "ghost", size: "sm", style: styles.resend }).on("click", Message.ClickedResend()).children("Send a new code"),
		),
})

export const example = {
	title: "Verify an email",
	description: "Type, paste or autofill the code: it's checked as soon as all six boxes are full. Try 424242, then any other code.",
	uses: "button",
}
