import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Clock, Effect, Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { SessionTimeout } from "../../../../src/SessionTimeout.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", justifyItems: "start", gap: space.md, fontSize: font.sm, color: color.fg },
	muted: { margin: 0, color: color.muted },
})

// a short session, so the warning comes soon: 30 seconds, warned for the last 20
const LENGTH = 30_000

const Message = UiSchema.TaggedEnum({
	Started: { at: Schema.Number },
	Extended: { at: Schema.Number },
	PressedStart: {},
	PressedStay: {},
	SignedOut: {},
	Expired: {},
})

// stands in for the server: renewing a session takes a moment
const Start = Command.make("SessionDemo.Start", {}, () => Effect.map(Clock.currentTimeMillis, (now) => Message.Started({ at: now + LENGTH })))
const Renew = Command.make("SessionDemo.Renew", {}, () =>
	Effect.sleep("600 millis").pipe(Effect.andThen(Clock.currentTimeMillis), Effect.map((now) => Message.Extended({ at: now + LENGTH }))))

export const ShortSession = Html.component({
	name: "ShortSession",
	model: Schema.Struct({ expiresAt: Schema.NullOr(Schema.Number), busy: Schema.Boolean, note: Schema.String }),
	message: Message,
}).make({
	init: () => ({ expiresAt: null, busy: false, note: "Signed out." }),
	update: {
		PressedStart: ($) => $.run(Start.make()),
		Started: ($, { at }) => $.evolve({ expiresAt: at, note: "Signed in. The warning comes in 10 seconds." }),
		PressedStay: ($) => $.evolve({ busy: true }).run(Renew.make()),
		Extended: ($, { at }) => $.evolve({ expiresAt: at, busy: false, note: "Session renewed for another 30 seconds." }),
		SignedOut: ($) => $.evolve({ expiresAt: null, busy: false, note: "You signed out." }),
		Expired: ($) => $.evolve({ expiresAt: null, busy: false, note: "The session ran out." }),
	},
	view: (h, { expiresAt, busy, note }) =>
		h.div.attrs(sx(styles.wrap)).children(
			h.p.attrs({ role: "status", ...sx(styles.muted) }).children(note),
			Button(h, { tone: "primary" }).disabled(expiresAt !== null).on("click", Message.PressedStart()).children("Sign in"),
			SessionTimeout(h, {
				key: "timeout",
				props: { expiresAt, warnFor: 20, busy },
				onEmit: {
					RequestedExtend: () => Message.PressedStay(),
					RequestedSignOut: () => Message.SignedOut(),
					RequestedExpire: () => Message.Expired(),
					RequestedSignIn: () => Message.PressedStart(),
				},
			}),
		),
})

export const example = { title: "A short session", description: "Sign in, then wait: the warning counts down the last 20 seconds. Stay signed in renews it; let it run out to see the end." }
