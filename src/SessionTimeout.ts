import { Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Clock, Schema, Stream } from "effect"
import { Button, ButtonLabel } from "./Button.ts"
import { Dialog, DialogBody } from "./Dialog.ts"
import { sx } from "./Sx.ts"
import { color, font, space, weight } from "./tokens.stylex.ts"
import { labels, localeOf, localeSource } from "./Locale.ts"
import { sessionTimeoutLabels } from "./locale/en/sessionTimeout.ts"

const { t } = labels(sessionTimeoutLabels)

// SessionTimeout: warns before a session ends for lack of activity, and lets the person keep it.
// A minute or two before `expiresAt` an alert dialog asks “Are you still there?” with the time left
// counting down; Stay signed in (or Escape) asks the app to extend the session, Sign out ends it now.
// When the time runs out it says so once and offers Sign in again. The app owns the session: it
// moves `expiresAt` on when it extends one (or on any request the person makes), and sets it to
// null once they're signed out.
//
//   SessionTimeout(h, { props: { expiresAt: model.session.expiresAt, busy: model.extending },
//     onEmit: { RequestedExtend: () => Msg.ExtendedSession(), RequestedSignOut: () => Msg.SignedOut(),
//       RequestedExpire: () => Msg.SessionExpired(), RequestedSignIn: () => Msg.WentToSignIn() } })
//
// Being warned with time to act and one press to extend is what WCAG 2.2.1 (Timing Adjustable) asks
// of a time limit.

export const SessionTimeoutProps = Schema.Struct({
	/** when the session ends, in epoch milliseconds; null while there's none */
	expiresAt: Schema.NullOr(Schema.Number),
	/** how long before the end it warns, in seconds; 120 by default, and at least 20 */
	warnFor: Schema.optional(Schema.Number),
	/** an extension is on its way: Stay signed in waits */
	busy: Schema.optional(Schema.Boolean),
	/** the time now, in epoch milliseconds, for a server render or a test; the clock takes over after */
	now: Schema.optional(Schema.Number),
	locale: Schema.optional(Schema.String),
})
export type SessionTimeoutProps = typeof SessionTimeoutProps.Type

export const SessionTimeoutEvents = UiSchema.TaggedEnum({
	/** keep the session: extend it and move `expiresAt` on */
	RequestedExtend: {},
	/** end the session now */
	RequestedSignOut: {},
	/** the time ran out: end the session; sent once for each `expiresAt` */
	RequestedExpire: {},
	/** after the session ended: go to sign-in */
	RequestedSignIn: {},
})

const SessionTimeoutMessage = UiSchema.TaggedEnum({
	Ticked: { now: Schema.Number },
	ClickedStay: {},
	ClickedSignOut: {},
	ClickedSignIn: {},
})

/** The seconds left before `expiresAt`, never below 0. */
export const secondsLeft = (expiresAt: number, now: number): number => Math.max(0, Math.ceil((expiresAt - now) / 1000))

/** Seconds as a clock: 125 is "2:05", 3725 is "1:02:05". */
export const formatCountdown = (seconds: number, locale?: string): string => {
	const two = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2, useGrouping: false })
	const one = new Intl.NumberFormat(locale, { useGrouping: false })
	const h = Math.floor(seconds / 3600)
	const m = Math.floor((seconds % 3600) / 60)
	const s = seconds % 60
	return h > 0 ? `${one.format(h)}:${two.format(m)}:${two.format(s)}` : `${one.format(m)}:${two.format(s)}`
}

// a screen reader hears the time left now and then, not every second
const spokenAt = (seconds: number) => seconds % 60 === 0 || seconds === 30 || seconds === 10

// ticks while there's a session to watch
const clock = Subscription.make("session-timeout-clock", "clock", () =>
	Stream.tick("1 second").pipe(
		Stream.mapEffect(() => Clock.currentTimeMillis),
		Stream.map((now) => SessionTimeoutMessage.Ticked({ now })),
	))

const styles = stylex.create({
	count: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums", color: color.fg },
	spoken: { position: "absolute", inlineSize: 1, blockSize: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	body: { display: "grid", gap: space.sm },
})

/** Warns before a session times out, counts down, and offers Stay signed in and Sign out. */
export const SessionTimeout = Html.component({
	name: "SessionTimeout",
	props: SessionTimeoutProps,
	model: Schema.Struct({
		now: Schema.NullOr(Schema.Number),
		/** the `expiresAt` already reported as run out, so it's reported once */
		expired: Schema.NullOr(Schema.Number),
		/** the time left last read aloud */
		spoken: Schema.NullOr(Schema.Number),
	}),
	message: SessionTimeoutMessage,
	events: SessionTimeoutEvents,
	reads: { locale: localeSource },
}).make({
	init: ({ props }) => ({ now: props.now ?? null, expired: null, spoken: null }),
	subscriptions: ($) => ($.props.expiresAt === null ? [] : [clock]),
	update: {
		Ticked: ($, { now }) => {
			const at = $.props.expiresAt
			if (at === null) return $.evolve({ now })
			const left = secondsLeft(at, now)
			const warnFor = Math.max(20, $.props.warnFor ?? 120)
			const spoken = left <= warnFor && spokenAt(left) ? left : $.model.spoken
			if (left === 0 && $.model.expired !== at) return $.evolve({ now, spoken, expired: at }).emit(SessionTimeoutEvents.RequestedExpire())
			// a new session (signed in again, maybe elsewhere) clears the last one's end
			return $.evolve({ now, spoken, expired: left > 0 ? null : $.model.expired })
		},
		ClickedStay: ($) => ($.props.busy === true ? $.model : $.evolve({ spoken: null }).emit(SessionTimeoutEvents.RequestedExtend())),
		ClickedSignOut: ($) => $.evolve({ expired: null, spoken: null }).emit(SessionTimeoutEvents.RequestedSignOut()),
		ClickedSignIn: ($) => $.evolve({ expired: null, spoken: null }).emit(SessionTimeoutEvents.RequestedSignIn()),
	},
	view: (h, model) => {
		const props = h.props
		const locale = localeOf(h, props.locale)
		const warnFor = Math.max(20, props.warnFor ?? 120)
		const at = props.expiresAt
		// ended: the session ran out while this page watched it, and the app hasn't moved on yet
		const ended = model.expired !== null && (at === null || at === model.expired)
		const left = at === null || model.now === null ? null : secondsLeft(at, model.now)
		const warning = !ended && left !== null && left <= warnFor
		if (ended) {
			return Dialog(h, {
				key: "session-ended",
				open: true,
				alert: true,
				size: "sm",
				onOpenChange: () => undefined,
				title: t(h, "sessionTimeout.signedOut"),
				description: t(h, "sessionTimeout.signedOutBody"),
				children: [],
				footer: [Button(h, { tone: "primary" }).on("click", SessionTimeoutMessage.ClickedSignIn()).children(t(h, "sessionTimeout.signInAgain"))],
			})
		}
		return Dialog(h, {
			key: "session-warning",
			open: warning,
			alert: true,
			size: "sm",
			// Escape is a press of Stay signed in: any action keeps the session
			onOpenChange: (open) => (open ? undefined : SessionTimeoutMessage.ClickedStay()),
			title: t(h, "sessionTimeout.stillThere"),
			description: t(h, "sessionTimeout.stillThereBody"),
			children: DialogBody(h, [
				h.div.attrs(sx(styles.body)).children(
					h.p.attrs({ "aria-hidden": "true", ...sx(styles.count) }).children(left === null ? "" : formatCountdown(left, locale)),
					h.p.attrs({ "aria-live": "polite", ...sx(styles.spoken) }).children(model.spoken === null ? "" : t(h, "sessionTimeout.inTime", { time: formatCountdown(model.spoken, locale) })),
				),
			]),
			footer: [
				Button(h).on("click", SessionTimeoutMessage.ClickedSignOut()).children(t(h, "sessionTimeout.signOut")),
				Button(h, { tone: "primary" })
					.attrs({ "aria-disabled": props.busy === true ? "true" : undefined })
					.on("click", SessionTimeoutMessage.ClickedStay())
					.children(ButtonLabel(h, props.busy === true, t(h, "sessionTimeout.staySignedIn"), t(h, "sessionTimeout.staying"))),
			],
		})
	},
})
