import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button } from "../Button.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import type { Tone } from "../variants.ts"
import { ConfirmDialog, formatDateTime, NoticeView, StatusBadge } from "./Status.ts"

// K-COMPUTER: watch an agent's computer or browser as it works. The screen is native media: an <img>
// (an MJPEG stream, or the latest frame the app has), a <video> (a recording), or an <iframe> (an
// interactive remote view, for a person who has taken control). Around it: what the machine is doing
// and for whom, the page it's on, and control: the agent asks a person to take over (a sign-in, a
// CAPTCHA), the person takes control and hands it back ("I'm done"). Recording a task, and the
// machine's own actions (update, reset), where the product has them.
//
// The app owns the machine: every change is an event, and the result comes back through props
// (`pending` while in flight, `refusal` when refused).

export const ComputerSource = Schema.Union([
	/** a live MJPEG stream or the latest frame (a URL, or a blob: or data: URL) */
	Schema.TaggedStruct("Image", { src: Schema.String }),
	/** a recording */
	Schema.TaggedStruct("Video", { src: Schema.String, poster: Schema.optional(Schema.String) }),
	/** an interactive remote view the app serves, for a person in control */
	Schema.TaggedStruct("Frame", { src: Schema.String }),
])
export type ComputerSource = typeof ComputerSource.Type

export const ComputerState = Schema.Literals([
	/** no machine yet */
	"unassigned",
	"booting",
	"live",
	/** on, with nothing running */
	"idle",
	/** stopped to save resources; the last frame shows dimmed */
	"asleep",
	/** busy with its own upkeep (updating, recovering, resetting) */
	"maintenance",
	"offline",
	"ended",
])
export type ComputerState = typeof ComputerState.Type

export const ComputerControl = Schema.Literals([
	/** the agent drives; the person watches */
	"agent",
	/** the agent asks the person to take over */
	"offered",
	/** the person drives; the agent waits */
	"person",
	/** nobody can take control here */
	"none",
])
export type ComputerControl = typeof ComputerControl.Type

/** One of the machine's own actions: "Update", "Restart browser", "Reset computer". */
export const ComputerAction = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** destructive actions ask first: what it removes */
	confirm: Schema.optional(Schema.Struct({ title: Schema.String, description: Schema.String })),
	disabled: Schema.optional(Schema.String),
})
export type ComputerAction = typeof ComputerAction.Type

export const ComputerViewProps = Schema.Struct({
	id: Schema.String,
	/** what it is, for the label and the image's alt: "Research bot's screen", "Browser" */
	label: Schema.String,
	source: Schema.optional(Schema.NullOr(ComputerSource)),
	state: ComputerState,
	/** the product's words for the state, and why: "Updating", "Asleep: idle for 10 minutes" */
	stateLabel: Schema.optional(Schema.String),
	reason: Schema.optional(Schema.String),
	/** who is on screen and for whom: "Research bot is working for Ada" */
	activity: Schema.optional(Schema.String),
	/** the page the browser is on, shown in an address bar */
	url: Schema.optional(Schema.String),
	control: ComputerControl,
	/** why the agent asks: "Sign in to your bank; I'll wait." */
	controlNote: Schema.optional(Schema.String),
	recording: Schema.optional(
		Schema.Struct({
			state: Schema.Literals(["off", "recording", "processing"]),
			/** ISO 8601: when it stops on its own */
			endsAt: Schema.optional(Schema.String),
			/** "Drafting a skill from what you showed" */
			note: Schema.optional(Schema.String),
		}),
	),
	actions: Schema.optional(Schema.Array(ComputerAction)),
	can: Schema.Array(Schema.Literals(["take", "return", "record"])),
	/** the person's time zone, for times shown */
	timeZone: Schema.String,
	locale: Schema.optional(Schema.String),
	aspect: Schema.optional(Schema.Literals(["16/9", "16/10", "4/3"])),
	/** opens the live view on its own (a larger window) */
	href: Schema.optional(Schema.String),
	pending: Schema.optional(Schema.NullOr(Schema.String)),
	refusal: Schema.optional(Schema.NullOr(Schema.String)),
	/** this view's id for agents; defaults to computer:<id> */
	agentId: Schema.optional(Schema.String),
})
export type ComputerViewProps = typeof ComputerViewProps.Type

const ComputerViewModel = Schema.Struct({
	/** the machine action waiting for confirmation */
	confirming: Schema.NullOr(Schema.String),
	/** a person asked to take control while the agent drives: it stops the agent, so it confirms */
	confirmingTake: Schema.Boolean,
})
type ComputerViewModel = typeof ComputerViewModel.Type

const ComputerViewMessage = UiSchema.TaggedEnum({
	ClickedTakeControl: {},
	ConfirmedTakeControl: {},
	ClickedReturnControl: {},
	ClickedStartRecording: {},
	ClickedStopRecording: {},
	ClickedAction: { action: Schema.String },
	ConfirmedAction: {},
	ClickedCancel: {},
})

export const ComputerViewEvents = UiSchema.TaggedEnum({
	RequestedTakeControl: { id: Schema.String },
	/** "I'm done" */
	RequestedReturnControl: { id: Schema.String },
	RequestedStartRecording: { id: Schema.String },
	RequestedStopRecording: { id: Schema.String },
	RequestedAction: { id: Schema.String, action: Schema.String },
})

const idle = (p: ComputerViewProps) => (p.pending ?? null) === null
const running = (p: ComputerViewProps) => p.state === "live" || p.state === "idle"
const canTake = (p: ComputerViewProps) =>
	p.can.includes("take") && idle(p) && running(p) && (p.control === "offered" || p.control === "agent")
const canReturn = (p: ComputerViewProps) => p.can.includes("return") && idle(p) && p.control === "person"
const canRecord = (p: ComputerViewProps, on: boolean) =>
	p.can.includes("record") &&
	idle(p) &&
	p.recording !== undefined &&
	(on ? p.recording.state === "off" && running(p) : p.recording.state === "recording")
const actionOf = (p: ComputerViewProps, id: string) => p.actions?.find((a) => a.id === id)
const canAct = (p: ComputerViewProps, id: string) => {
	const action = actionOf(p, id)
	return action !== undefined && action.disabled === undefined && idle(p) && p.state !== "ended"
}

/** Agents read what the machine is doing; they can record, run its actions, and hand control back. Taking control from a working agent, and destructive actions, need a person's confirmation. */
const ComputerViewAgent = Agent.contract({
	component: "ComputerView",
	message: ComputerViewMessage,
	id: (props: ComputerViewProps) => props.agentId ?? `computer:${props.id}`,
	label: (_model: ComputerViewModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			state: Schema.String,
			reason: Schema.NullOr(Schema.String),
			activity: Schema.NullOr(Schema.String),
			url: Schema.NullOr(Schema.String),
			control: Schema.String,
			controlNote: Schema.NullOr(Schema.String),
			recording: Schema.NullOr(Schema.String),
			pending: Schema.NullOr(Schema.String),
			refusal: Schema.NullOr(Schema.String),
		}),
		from: (_m, p) => ({
			state: p.stateLabel ?? p.state,
			reason: p.reason ?? null,
			activity: p.activity ?? null,
			url: p.url ?? null,
			control: p.control,
			controlNote: p.controlNote ?? null,
			recording: p.recording?.state ?? null,
			pending: p.pending ?? null,
			refusal: p.refusal ?? null,
		}),
	},
	choices: (_m: ComputerViewModel, p: ComputerViewProps) =>
		(p.actions ?? []).flatMap((a) => (a.disabled === undefined ? [{ value: a.id, label: a.label }] : [])),
	actions: {
		ClickedTakeControl: {
			description: "Take control of the screen (the agent pauses). Taking it from a working agent asks first.",
			enabled: (m, p) => !m.confirmingTake && canTake(p),
		},
		ConfirmedTakeControl: {
			description: "Take control from the working agent. Name the computer as your target.",
			consequential: true,
			enabled: (m, p) => m.confirmingTake && canTake(p),
			target: (_m, p) => ({ id: p.id, control: p.control }),
		},
		ClickedReturnControl: { description: "Hand control back to the agent (I'm done)", enabled: (_m, p) => canReturn(p) },
		ClickedStartRecording: { description: "Start recording a task to teach it", enabled: (_m, p) => canRecord(p, true) },
		ClickedStopRecording: { description: "Stop recording", enabled: (_m, p) => canRecord(p, false) },
		ClickedAction: {
			description: "Run one of the machine's actions by id (see page_query). Destructive ones ask first.",
			enabled: (m, p) => m.confirming === null && (p.actions ?? []).some((a) => canAct(p, a.id)),
			check: (_m, p, message: { readonly action: string }) => {
				const action = actionOf(p, message.action)
				return action === undefined ? `${message.action} isn't an action here.` : action.disabled
			},
		},
		ConfirmedAction: {
			description: "Run the destructive action being confirmed. Name it as your target.",
			consequential: true,
			enabled: (m, p) => m.confirming !== null && canAct(p, m.confirming),
			target: (m, p) => ({ id: p.id, action: m.confirming }),
		},
	},
})

const styles = stylex.create({
	wrap: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0, color: color.fg, fontSize: font.base },
	head: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, flexWrap: "wrap" },
	title: { margin: 0, fontSize: font.base, fontWeight: 600, letterSpacing: "-0.01em" },
	activity: { flexGrow: 1, minWidth: 0, margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	headActions: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	window: {
		display: "flex",
		flexDirection: "column",
		overflow: "hidden",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.md,
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.ease,
	},
	// the person is driving: an ink ring says so at a glance
	windowPerson: {
		borderColor: color.fg,
		boxShadow: `0 0 0 3px color-mix(in srgb, ${color.fg} 10%, transparent)`,
	},
	windowOffered: { borderColor: color.controlLine },
	bar: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		height: 40,
		paddingInline: space.md,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	address: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		flexGrow: 1,
		minWidth: 0,
		height: 26,
		paddingInline: space.md,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		fontFamily: font.mono,
		fontSize: font.xs,
		color: color.muted,
	},
	addressText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	lock: { flexShrink: 0, color: color.faint },
	live: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		flexShrink: 0,
		fontSize: font.xs,
		fontWeight: 600,
		color: color.danger,
	},
	liveDot: {
		width: 6,
		height: 6,
		borderRadius: radius.full,
		backgroundColor: color.danger,
		animationName: { default: stylex.keyframes({ "0%": { opacity: 1 }, "50%": { opacity: 0.3 }, "100%": { opacity: 1 } }), "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "1.6s",
		animationIterationCount: "infinite",
	},
	screen: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		overflow: "hidden",
		backgroundColor: color.app,
	},
	r169: { aspectRatio: "16 / 9" },
	r1610: { aspectRatio: "16 / 10" },
	r43: { aspectRatio: "4 / 3" },
	media: { gridRow: "1", gridColumn: "1", width: "100%", height: "100%", objectFit: "contain", borderWidth: 0, display: "block" },
	dim: { opacity: 0.35, filter: "grayscale(0.6)" },
	overlay: {
		gridRow: "1", gridColumn: "1",
		zIndex: 1,
		display: "flex",
		flexDirection: "column",
		alignItems: "center",
		gap: space.sm,
		maxWidth: 360,
		paddingBlock: space.lg,
		paddingInline: space.xl,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: shadow.lg,
		textAlign: "center",
	},
	overlayTitle: { margin: 0, fontSize: font.base, fontWeight: 600, letterSpacing: "-0.01em" },
	overlayText: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: 1.45 },
	pulse: {
		width: 28,
		height: 28,
		borderRadius: radius.full,
		borderWidth: 2,
		borderStyle: "solid",
		borderColor: color.line,
		borderTopColor: color.fg,
		animationName: { default: stylex.keyframes({ from: { rotate: "0deg" }, to: { rotate: "360deg" } }), "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "0.9s",
		animationTimingFunction: "linear",
		animationIterationCount: "infinite",
	},
	// a banner across the bottom of the screen while control is offered or held
	banner: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		flexWrap: "wrap",
		paddingInline: space.lg,
		paddingBlock: space.md,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		fontSize: font.sm,
	},
	bannerOffered: { backgroundColor: color.raised },
	bannerPerson: { backgroundColor: color.raised },
	bannerText: { flexGrow: 1, minWidth: 0, margin: 0, lineHeight: 1.45 },
	bannerStrong: { fontWeight: 600 },
	why: { fontSize: font.xs, color: color.muted },
	rec: { display: "inline-flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted },
	link: {
		color: color.accent,
		fontSize: font.sm,
		textUnderlineOffset: 2,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
})

const stateWords: Record<ComputerState, { readonly tone: Tone; readonly label: string }> = {
	unassigned: { tone: "neutral", label: "No computer yet" },
	booting: { tone: "info", label: "Starting" },
	live: { tone: "success", label: "Live" },
	idle: { tone: "neutral", label: "Idle" },
	asleep: { tone: "neutral", label: "Asleep" },
	maintenance: { tone: "warning", label: "Busy" },
	offline: { tone: "danger", label: "Offline" },
	ended: { tone: "neutral", label: "Ended" },
}

const ratios = { "16/9": styles.r169, "16/10": styles.r1610, "4/3": styles.r43 } as const

/**
 * The agent's computer, live. Put it in the right-hand pane of a session, or on its own page.
 *
 *   ComputerView(h, { props: { id, label: "Research bot's screen", source: { _tag: "Image", src },
 *     state: "live", control: "agent", can: ["take", "return"], timeZone }, onEmit: { ... } })
 */
export const ComputerView = Html.component({
	name: "ComputerView",
	props: ComputerViewProps,
	model: ComputerViewModel,
	message: ComputerViewMessage,
	events: ComputerViewEvents,
}).make({
	init: () => ({ confirming: null, confirmingTake: false }),
	subscriptions: ($) => [ComputerViewAgent($)],
	update: {
		ClickedTakeControl: ($) => {
			if (!canTake($.props)) return $.model
			// taking over when asked goes at once; taking it from a working agent asks first
			return $.props.control === "offered"
				? $.emit(ComputerViewEvents.RequestedTakeControl({ id: $.props.id }))
				: $.evolve({ confirmingTake: true })
		},
		ConfirmedTakeControl: ($) =>
			$.model.confirmingTake && canTake($.props)
				? $.evolve({ confirmingTake: false }).emit(ComputerViewEvents.RequestedTakeControl({ id: $.props.id }))
				: $.evolve({ confirmingTake: false }),
		ClickedReturnControl: ($) =>
			canReturn($.props) ? $.emit(ComputerViewEvents.RequestedReturnControl({ id: $.props.id })) : $.model,
		ClickedStartRecording: ($) =>
			canRecord($.props, true) ? $.emit(ComputerViewEvents.RequestedStartRecording({ id: $.props.id })) : $.model,
		ClickedStopRecording: ($) =>
			canRecord($.props, false) ? $.emit(ComputerViewEvents.RequestedStopRecording({ id: $.props.id })) : $.model,
		ClickedAction: ($, { action }) => {
			if (!canAct($.props, action)) return $.model
			return actionOf($.props, action)?.confirm === undefined
				? $.emit(ComputerViewEvents.RequestedAction({ id: $.props.id, action }))
				: $.evolve({ confirming: action })
		},
		ConfirmedAction: ($) => {
			const action = $.model.confirming
			return action !== null && canAct($.props, action)
				? $.evolve({ confirming: null }).emit(ComputerViewEvents.RequestedAction({ id: $.props.id, action }))
				: $.evolve({ confirming: null })
		},
		ClickedCancel: ($) => $.evolve({ confirming: null, confirmingTake: false }),
	},
	view: (h, model) => {
		const p = h.props
		const pending = p.pending ?? null
		const source = p.source ?? null
		const titleId = `computer-${p.id}-title`
		const state = stateWords[p.state]
		// while control is offered or held, that is what the person needs to know first
		const badge: { readonly tone: Tone; readonly label: string } =
			p.stateLabel !== undefined
				? { tone: state.tone, label: p.stateLabel }
				: p.control === "offered" && running(p)
					? { tone: "warning", label: "Needs you" }
					: p.control === "person" && running(p)
						? { tone: "accent", label: "You have control" }
						: state
		const confirming = model.confirming === null ? undefined : actionOf(p, model.confirming)
		const showsMedia = source !== null && p.state !== "unassigned" && p.state !== "booting"
		const dim = p.state === "asleep" || p.state === "offline" || p.state === "maintenance" || p.state === "ended"
		const alt = `${p.label}${p.url === undefined ? "" : `, showing ${p.url}`}`
		const recording = p.recording
		const where = { timeZone: p.timeZone, locale: p.locale }

		const media =
			source === null
				? null
				: source._tag === "Image"
					? h.img.attrs({ src: source.src, alt, ...sx(styles.media, dim && styles.dim) })
					: source._tag === "Video"
						? h.video.attrs({
								src: source.src,
								poster: source.poster,
								controls: "",
								playsinline: "",
								"aria-label": alt,
								...sx(styles.media, dim && styles.dim),
							})
						: h.iframe.attrs({
								src: source.src,
								title: alt,
								allow: "clipboard-read; clipboard-write",
								...sx(styles.media, dim && styles.dim),
							})

		const overlay =
			p.state === "unassigned"
				? { title: p.stateLabel ?? state.label, text: p.reason ?? "A computer is set up the first time an agent needs one.", spin: false }
				: p.state === "booting"
					? { title: p.stateLabel ?? "Starting the computer…", text: p.reason, spin: true }
					: p.state === "asleep"
						? { title: p.stateLabel ?? state.label, text: p.reason ?? "It wakes when the agent has work.", spin: false }
						: p.state === "maintenance"
							? { title: p.stateLabel ?? state.label, text: p.reason, spin: true }
							: p.state === "offline"
								? { title: p.stateLabel ?? state.label, text: p.reason, spin: false }
								: source === null
									? { title: "Nothing on screen yet", text: p.reason, spin: false }
									: undefined

		return h.section.attrs({ "aria-labelledby": titleId, ...sx(styles.wrap) }).children(
			h.header.key("head").attrs(sx(styles.head)).children(
				h.h3.attrs({ id: titleId, ...sx(styles.title) }).children(p.label),
				StatusBadge(h, badge),
				h.p.attrs({ role: "status", ...sx(styles.activity) }).children(p.activity ?? ""),
				h.div.attrs(sx(styles.headActions)).children(
					recording !== undefined &&
						recording.state === "recording" &&
						h.span
							.attrs(sx(styles.rec))
							.children(
								h.span.attrs(sx(styles.live)).children(h.span.attrs(sx(styles.liveDot)), "Recording"),
								recording.endsAt !== undefined &&
									h.span.children(
										"stops at ",
										h.time.attrs({ datetime: recording.endsAt }).children(formatDateTime(recording.endsAt, where)),
									),
							),
					recording !== undefined &&
						recording.state === "processing" &&
						h.span.attrs(sx(styles.rec)).children(recording.note ?? "Processing the recording…"),
					p.can.includes("record") &&
						recording?.state === "off" &&
						Button(h, { size: "sm" })
							.disabled(!canRecord(p, true))
							.on("click", ComputerViewMessage.ClickedStartRecording())
							.children(pending === "record" ? "Starting…" : "Record a task"),
					p.can.includes("record") &&
						recording?.state === "recording" &&
						Button(h, { size: "sm", tone: "danger", emphasis: "soft" })
							.disabled(!canRecord(p, false))
							.on("click", ComputerViewMessage.ClickedStopRecording())
							.children(pending === "record" ? "Stopping…" : "Stop recording"),
					// an action that's off says why beside it, not in a title that touch and focus never show
					...(p.actions ?? []).flatMap((a) => {
						const whyId = h.id(`action-${a.id}-why`)
						return [
							Button(h, { size: "sm", emphasis: "ghost", tone: a.confirm === undefined ? "neutral" : "danger" })
								.attrs({ "aria-describedby": a.disabled === undefined ? undefined : whyId })
								.disabled(!canAct(p, a.id))
								.on("click", ComputerViewMessage.ClickedAction({ action: a.id }))
								.children(pending === a.id ? `${a.label}…` : a.label),
							a.disabled !== undefined && h.span.attrs({ id: whyId, ...sx(styles.why) }).children(a.disabled),
						]
					}),
					p.href !== undefined && h.a.attrs({ href: p.href, target: "_blank", rel: "noopener", ...sx(styles.link) }).children("Open"),
				),
			),
			(p.refusal ?? null) !== null &&
				h.div.key("refusal").children(NoticeView(h, { tone: "danger", text: p.refusal ?? "" })),
			h.div
				.key("window")
				.attrs(
					sx(
						styles.window,
						p.control === "person" && styles.windowPerson,
						p.control === "offered" && styles.windowOffered,
					),
				)
				.children(
					p.url !== undefined &&
						h.div.attrs(sx(styles.bar)).children(
							h.div
								.attrs({ role: "group", "aria-label": "Address", ...sx(styles.address) })
								.children(
									p.url.startsWith("https:") &&
										h.svg
											.attrs({
												width: "10",
												height: "10",
												viewBox: "0 0 10 10",
												role: "img",
												"aria-label": "Secure connection",
												...sx(styles.lock),
											})
											.children(
												h.rect.attrs({ x: "1.5", y: "4.5", width: "7", height: "5", rx: "1", fill: "currentColor" }),
												h.path.attrs({
													d: "M3 4.5V3a2 2 0 0 1 4 0v1.5",
													fill: "none",
													stroke: "currentColor",
													"stroke-width": "1.2",
												}),
											),
									h.span.attrs({ title: p.url, ...sx(styles.addressText) }).children(p.url),
								),
						),
					h.div
						.attrs({
							"aria-busy": p.state === "booting" || p.state === "maintenance" ? "true" : undefined,
							...sx(styles.screen, ratios[p.aspect ?? "16/10"]),
						})
						.children(
							showsMedia && media,
							overlay !== undefined &&
								h.div
									.attrs(sx(styles.overlay))
									.children(
										overlay.spin && h.span.attrs({ "aria-hidden": "true", ...sx(styles.pulse) }),
										h.p.attrs(sx(styles.overlayTitle)).children(overlay.title),
										overlay.text !== undefined && h.p.attrs(sx(styles.overlayText)).children(overlay.text),
									),
						),
					p.control === "offered" &&
						h.div
							.attrs({ role: "alert", ...sx(styles.banner, styles.bannerOffered) })
							.children(
								h.p
									.attrs(sx(styles.bannerText))
									.children(
										h.span.attrs(sx(styles.bannerStrong)).children("The agent needs you. "),
										p.controlNote ?? "Take over to finish this step, then hand it back.",
									),
								p.can.includes("take") &&
									Button(h, { size: "sm", tone: "primary" })
										.disabled(!canTake(p))
										.on("click", ComputerViewMessage.ClickedTakeControl())
										.children(pending === "take" ? "Taking over…" : "Take over"),
							),
					p.control === "person" &&
						h.div
							.attrs({ role: "status", ...sx(styles.banner, styles.bannerPerson) })
							.children(
								h.p
									.attrs(sx(styles.bannerText))
									.children(
										h.span.attrs(sx(styles.bannerStrong)).children("You have control. "),
										p.controlNote ?? "The agent waits until you hand it back.",
									),
								p.can.includes("return") &&
									Button(h, { size: "sm", tone: "primary" })
										.disabled(!canReturn(p))
										.on("click", ComputerViewMessage.ClickedReturnControl())
										.children(pending === "return" ? "Handing back…" : "I'm done"),
							),
					p.control === "agent" &&
						p.can.includes("take") &&
						running(p) &&
						h.div
							.attrs(sx(styles.banner))
							.children(
								h.p
									.attrs(sx(styles.bannerText, styles.overlayText))
									.children("You're watching. Taking control pauses the agent."),
								Button(h, { size: "sm" })
									.disabled(!canTake(p))
									.on("click", ComputerViewMessage.ClickedTakeControl())
									.children(pending === "take" ? "Taking control…" : "Take control"),
							),
				),
			ConfirmDialog(h, {
				open: model.confirmingTake || confirming !== undefined,
				title: model.confirmingTake ? "Take control from the agent?" : (confirming?.confirm?.title ?? ""),
				description: model.confirmingTake
					? "The agent stops where it is until you hand control back."
					: (confirming?.confirm?.description ?? ""),
				confirmLabel: model.confirmingTake ? "Take control" : (confirming?.label ?? "Confirm"),
				onCancel: ComputerViewMessage.ClickedCancel(),
				onConfirm: model.confirmingTake ? ComputerViewMessage.ConfirmedTakeControl() : ComputerViewMessage.ConfirmedAction(),
			}),
		)
	},
})
