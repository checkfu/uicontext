import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Clock, Effect, Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { SessionTimeout } from "../../../../src/SessionTimeout.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({ wrap: { display: "flex", flexWrap: "wrap", gap: space.sm } })

// an hour-long countdown in Arabic digits, an extension that never comes back, and the end itself
const Message = UiSchema.TaggedEnum({ Opened: { at: Schema.Number }, PressedOpen: { left: Schema.Number }, Stayed: {}, Closed: {} })

const Open = Command.make("SessionWorstCase.Open", { args: { left: Schema.Number } }, ({ left }) =>
	Effect.map(Clock.currentTimeMillis, (now) => Message.Opened({ at: now + left })))

export const SessionTimeoutWorstCase = Html.component({
	name: "SessionTimeoutWorstCase",
	model: Schema.Struct({ expiresAt: Schema.NullOr(Schema.Number), busy: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ expiresAt: null, busy: false }),
	update: {
		PressedOpen: ($, { left }) => $.evolve({ busy: false }).run(Open.make({ left })),
		Opened: ($, { at }) => $.evolve({ expiresAt: at }),
		Stayed: ($) => $.evolve({ busy: true }),
		Closed: ($) => $.evolve({ expiresAt: null, busy: false }),
	},
	view: (h, { expiresAt, busy }) =>
		h.div.attrs(sx(styles.wrap)).children(
			Button(h).on("click", Message.PressedOpen({ left: 3_725_000 })).children("An hour left, in Arabic"),
			Button(h).on("click", Message.PressedOpen({ left: 3_000 })).children("Three seconds left"),
			SessionTimeout(h, {
				key: "worst",
				props: { expiresAt, warnFor: 7200, busy, locale: "ar-EG" },
				onEmit: {
					RequestedExtend: () => Message.Stayed(),
					RequestedSignOut: () => Message.Closed(),
					RequestedExpire: () => Message.Closed(),
					RequestedSignIn: () => Message.Closed(),
				},
			}),
		),
})

export const example = { title: "Worst case" }
