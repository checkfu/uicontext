import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { labels } from "./locale/labels.ts"
import { callRingLabels } from "./locale/en/callRing.ts"
import { Avatar } from "./Glyph.ts"
import { sx } from "./Sx.ts"
import { color, corner, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { CallRingLogic, CallRingMessage, isWaiting, type RingAction, ringActionLabel, ringActions, ringLine } from "./CallRing.core.ts"

export { CallRingEvents, CallRingProps, RingDirection, RingStatus } from "./CallRing.core.ts"

// A one-to-one call before it starts, in the browser: the person, where it stands ("Calling…",
// "Incoming video call", "No answer"), and the buttons that fit (./CallRing.core.ts). A ring that
// waits pulses around the face, still under reduced motion; an incoming one is an alert dialog, so a
// screen reader hears it at once and Accept has focus.
//
//   CallRing(h, { key: "ring", props: { direction: "incoming", person, video: true, status: "ringing" },
//     onEmit: { RequestedAccept, RequestedDecline } })

const { t } = labels(callRingLabels)

const pulse = stylex.keyframes({ "0%": { transform: "scale(1)", opacity: 0.55 }, "100%": { transform: "scale(1.45)", opacity: 0 } })

const styles = stylex.create({
	card: {
		display: "grid",
		justifyItems: "center",
		gap: space.md,
		inlineSize: "20rem",
		maxInlineSize: "100%",
		padding: space.xl,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		boxShadow: elevation.menu,
		textAlign: "center",
	},
	face: { position: "relative", display: "grid", placeItems: "center" },
	halo: {
		position: "absolute",
		inset: 0,
		borderRadius: "50%",
		backgroundColor: color.success,
		pointerEvents: "none",
		animationName: { default: pulse, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "1.6s",
		animationIterationCount: "infinite",
		animationTimingFunction: motion.ease,
		opacity: { default: null, "@media (prefers-reduced-motion: reduce)": 0 },
	},
	name: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, color: color.fg, overflowWrap: "anywhere" },
	line: { margin: 0, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	actions: { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: space.sm, marginBlockStart: space.xs },
})

const toneOf = (action: RingAction) =>
	action === "decline" || action === "cancel" ? { tone: "danger" as const } : action === "accept" || action === "accept-video" || action === "call-again" || action === "call-audio" ? { tone: "success" as const } : { emphasis: "ghost" as const }

export const CallRing = /* @__PURE__ */ Html.component(CallRingLogic).make({
	view: (h) => {
		const props = h.props
		const say = (key: Parameters<typeof t>[1]) => t(h, key)
		const line = ringLine(props, say)
		const incoming = props.direction === "incoming" && isWaiting(props)
		const actions = ringActions(props)
		return h.div
			.attrs({
				role: incoming ? "alertdialog" : "status",
				"aria-label": `${props.person.name}, ${line}`,
				"aria-live": incoming ? undefined : "polite",
				...sx(styles.card),
			})
			.children(
				h.div.attrs(sx(styles.face)).children(
					isWaiting(props) && h.span.attrs({ "aria-hidden": "true", ...sx(styles.halo) }),
					Avatar(h, { id: props.person.id, name: props.person.name, ...(props.person.image === undefined ? {} : { image: props.person.image }) }, 64),
				),
				h.p.attrs(sx(styles.name)).children(props.person.name),
				h.p.attrs(sx(styles.line)).children(line),
				h.div.attrs(sx(styles.actions)).children(
					...actions.map((action) =>
						Button(h, { size: "sm", ...toneOf(action) })
							.key(action)
							.attrs({ autofocus: incoming && action === "accept" ? "" : undefined })
							.on("click", CallRingMessage.Pressed({ action }))
							.children(ringActionLabel(action, say)),
					),
				),
			)
	},
})
