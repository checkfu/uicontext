import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button, ButtonLabel } from "./Button.ts"
import { sx, liveRegion } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke } from "./tokens.stylex.ts"
import type { Tone } from "./variants.ts"
import { ConfirmDialog } from "./Dialog.ts"
import { formatDateTime } from "./domain/Time.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { Outcome, pendingOf, refusalOf } from "./domain/Outcome.ts"
import { Callout } from "./Callout.ts"
import { labels, localeSource, withLocale } from "./Locale.ts"
import { computerLabels } from "./locale/en/computer.ts"

const english = computerLabels
const { t, tParts } = labels(english)
type LabelKey = keyof typeof english

// Computer: watch an agent's computer or browser as it works. The screen is native media: an <img>
// (an MJPEG stream, or the latest frame the app has), a <video> (a recording), or an <iframe> (an
// interactive remote view, for a person who has taken control). Around it: what the machine is doing
// and for whom, the page it's on, and control: the agent asks a person to take over (a sign-in, a
// CAPTCHA), the person takes control and hands it back ("Hand back"). Recording a task, and the
// machine's own actions (update, reset), where the product has them.
//
// The app owns the machine: every change is an event, and the result comes back through props
// as an `outcome` whose request is the action ("take", "return", "record", or a machine action's id):
// pending while in flight, refused with the reason.

export const ComputerSource = Schema.Union([
	/** a live MJPEG stream or the latest frame (a URL, or a blob: or data: URL) */
	Schema.TaggedStruct("Image", { src: Schema.String }),
	/** a recording */
	Schema.TaggedStruct("Video", { src: Schema.String, poster: Schema.optional(Schema.String) }),
	/** an interactive remote view the app serves, for a person in control */
	Schema.TaggedStruct("Frame", { src: Schema.String }),
])
export type ComputerSource = typeof ComputerSource.Type

// The machine's own lifecycle (booting, live, asleep, offline...), not the status of a run: the work it
// does shows elsewhere with RunStatus, while this says whether there's a screen to watch.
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
	/** the view lost its connection and is trying again; the last frame shows dimmed */
	"reconnecting",
	/** the view can't reach the machine; the person can try again (`can` "reconnect") */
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
	/** identifies the computer in the events the view sends */
	id: Schema.String,
	/** what it is, for the label and the image's alt: "Research bot's screen", "Browser" */
	label: Schema.String,
	/** what to show: a live image or stream, a recording, or an interactive frame; null before there's a screen */
	source: Schema.optional(Schema.NullOr(ComputerSource)),
	/** the machine's lifecycle: unassigned, booting, live, idle, asleep, maintenance, offline or ended */
	state: ComputerState,
	/** the product's words for the state, and why: "Updating", "Asleep: idle for 10 minutes" */
	stateLabel: Schema.optional(Schema.String),
	/** why it's in this state, shown under the screen: "Lost connection 2 minutes ago" */
	reason: Schema.optional(Schema.String),
	/** who is on screen and for whom: "Research bot is working for Ada" */
	activity: Schema.optional(Schema.String),
	/** the page the browser is on, shown in an address bar */
	url: Schema.optional(Schema.String),
	/** who drives: the agent, the person, the agent offering control, or nobody */
	control: ComputerControl,
	/** why the agent asks: "Sign in to your bank; I'll wait." */
	controlNote: Schema.optional(Schema.String),
	/** recording what the person shows: off, recording or processing, and when it stops */
	recording: Schema.optional(
		Schema.Struct({
			state: Schema.Literals(["off", "recording", "processing"]),
			/** ISO 8601: when it stops on its own */
			endsAt: Schema.optional(Schema.String),
			/** "Drafting a skill from what you showed" */
			note: Schema.optional(Schema.String),
		}),
	),
	/** the machine's own actions: Update, Restart browser, Reset computer */
	actions: Schema.optional(Schema.Array(ComputerAction)),
	/** what this person may do: take or return control, record, and reconnect a lost view */
	can: Schema.Array(Schema.Literals(["take", "return", "record", "reconnect"])),
	/** the person's time zone, for times shown */
	timeZone: Schema.String,
	/** formats times shown; the reader's own when left out */
	locale: Schema.optional(Schema.String),
	/** the screen's shape; "16/10" by default */
	aspect: Schema.optional(Schema.Literals(["16/9", "16/10", "4/3"])),
	/** opens the live view on its own (a larger window) */
	href: Schema.optional(Schema.String),
	/** the app's answer to the request in flight; its request is the action's id */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** this view's id for agents; defaults to computer:<id> */
	agentId: Schema.optional(Schema.String),
})
export type ComputerViewProps = typeof ComputerViewProps.Type

const ComputerViewModel = Schema.Struct({
	/** the machine action waiting for confirmation */
	confirming: Schema.NullOr(Schema.String),
	/** a person asked to take control while the agent drives: it stops the agent, so it confirms */
	confirmingTake: Schema.Boolean,
	/** what the confirmation shows ("take" or an action id), kept while it fades out */
	shown: Schema.NullOr(Schema.String),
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
	ClickedReconnect: {},
})

export const ComputerViewEvents = UiSchema.TaggedEnum({
	/** the person asked to take control, after confirming when the agent is working */
	RequestedTakeControl: { id: Schema.String },
	/** "Hand back" */
	RequestedReturnControl: { id: Schema.String },
	/** the person started recording what they show the agent */
	RequestedStartRecording: { id: Schema.String },
	/** the person stopped the recording */
	RequestedStopRecording: { id: Schema.String },
	/** the person picked one of `actions`, after confirming a destructive one */
	RequestedAction: { id: Schema.String, action: Schema.String },
	/** the person asked to reach the machine again after the view lost it */
	RequestedReconnect: { id: Schema.String },
})

const idle = (p: ComputerViewProps) => pendingOf(p.outcome) === null
const running = (p: ComputerViewProps) => p.state === "live" || p.state === "idle"
const canTake = (p: ComputerViewProps) =>
	p.can.includes("take") && idle(p) && running(p) && (p.control === "offered" || p.control === "agent")
const canReturn = (p: ComputerViewProps) => p.can.includes("return") && idle(p) && p.control === "person"
const canRecord = (p: ComputerViewProps, on: boolean) =>
	p.can.includes("record") &&
	idle(p) &&
	p.recording !== undefined &&
	(on ? p.recording.state === "off" && running(p) : p.recording.state === "recording")
const canReconnect = (p: ComputerViewProps) => p.can.includes("reconnect") && idle(p) && p.state === "offline"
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
			outcome: Schema.NullOr(Outcome),
		}),
		from: (_m, p) => ({
			state: p.stateLabel ?? p.state,
			reason: p.reason ?? null,
			activity: p.activity ?? null,
			url: p.url ?? null,
			control: p.control,
			controlNote: p.controlNote ?? null,
			recording: p.recording?.state ?? null,
			outcome: p.outcome ?? null,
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
		ClickedReturnControl: { description: "Hand control back to the agent", enabled: (_m, p) => canReturn(p) },
		ClickedReconnect: {
			description: "Reach the machine again after the view lost its connection",
			enabled: (_m, p) => canReconnect(p),
		},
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
		overflow: "clip",
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.raised,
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
		height: `calc(${density.header} - 12px)`,
		paddingInline: space.md,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	address: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		flexGrow: 1,
		minWidth: 0,
		height: `calc(${density.control} - 6px)`,
		paddingInline: space.md,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		fontFamily: font.mono,
		fontVariantLigatures: "none",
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
		borderRadius: corner.pill,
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
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
		textAlign: "center",
	},
	overlayTitle: { margin: 0, fontSize: font.base, fontWeight: 600, letterSpacing: "-0.01em" },
	overlayText: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: 1.45 },
	pulse: {
		width: 28,
		height: 28,
		borderRadius: corner.pill,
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
		borderTopWidth: stroke.hairline,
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

const stateWords: Record<ComputerState, { readonly tone: Tone; readonly label: LabelKey }> = {
	unassigned: { tone: "neutral", label: "computer.noComputerYet" },
	booting: { tone: "info", label: "computer.stateStarting" },
	live: { tone: "success", label: "computer.live" },
	idle: { tone: "neutral", label: "computer.stateIdle" },
	asleep: { tone: "neutral", label: "computer.stateAsleep" },
	maintenance: { tone: "warning", label: "computer.stateBusy" },
	reconnecting: { tone: "warning", label: "computer.stateReconnecting" },
	offline: { tone: "danger", label: "computer.stateOffline" },
	ended: { tone: "neutral", label: "computer.stateEnded" },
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
	reads: { locale: localeSource },
}).make({
	init: () => ({ confirming: null, confirmingTake: false, shown: null }),
	subscriptions: ($) => [ComputerViewAgent($)],
	update: {
		ClickedTakeControl: ($) => {
			if (!canTake($.props)) return $.model
			// taking over when asked goes at once; taking it from a working agent asks first
			return $.props.control === "offered"
				? $.emit(ComputerViewEvents.RequestedTakeControl({ id: $.props.id }))
				: $.evolve({ confirmingTake: true, shown: "take" })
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
				: $.evolve({ confirming: action, shown: action })
		},
		ConfirmedAction: ($) => {
			const action = $.model.confirming
			return action !== null && canAct($.props, action)
				? $.evolve({ confirming: null }).emit(ComputerViewEvents.RequestedAction({ id: $.props.id, action }))
				: $.evolve({ confirming: null })
		},
		ClickedCancel: ($) => $.evolve({ confirming: null, confirmingTake: false }),
		ClickedReconnect: ($) =>
			canReconnect($.props) ? $.emit(ComputerViewEvents.RequestedReconnect({ id: $.props.id })) : $.model,
	},
	view: (h, model) => {
		const p = withLocale(h, h.props)
		const pending = pendingOf(p.outcome)
		const source = p.source ?? null
		const titleId = `computer-${p.id}-title`
		const state = stateWords[p.state]
		// while control is offered or held, that is what the person needs to know first
		const badge: { readonly tone: Tone; readonly label: string } =
			p.stateLabel !== undefined
				? { tone: state.tone, label: p.stateLabel }
				: p.control === "offered" && running(p)
					? { tone: "warning", label: t(h, "computer.needsYou") }
					: p.control === "person" && running(p)
						? { tone: "accent", label: t(h, "computer.youHaveControl2") }
						: { tone: state.tone, label: t(h, state.label) }
		// the dialog keeps its words while it fades out
		const takeShown = model.confirmingTake || (model.confirming === null && model.shown === "take")
		const confirming = model.shown === null || takeShown ? undefined : actionOf(p, model.shown)
		const showsMedia = source !== null && p.state !== "unassigned" && p.state !== "booting"
		const dim =
			p.state === "asleep" ||
			p.state === "offline" ||
			p.state === "reconnecting" ||
			p.state === "maintenance" ||
			p.state === "ended"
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

		const overlay = ((): { readonly title: string; readonly text: string | undefined; readonly spin: boolean } | undefined => {
			const title = (fallback: string) => p.stateLabel ?? fallback
			switch (p.state) {
				case "unassigned":
					return { title: title(t(h, state.label)), text: p.reason ?? t(h, "computer.aComputerIsSet"), spin: false }
				case "booting":
					return { title: title("Starting the computer…"), text: p.reason, spin: true }
				case "asleep":
					return { title: title(t(h, state.label)), text: p.reason ?? t(h, "computer.itWakesWhenThe"), spin: false }
				case "maintenance":
					return { title: title(t(h, state.label)), text: p.reason, spin: true }
				case "reconnecting":
					return { title: title("Reconnecting…"), text: p.reason ?? t(h, "computer.theViewDroppedThe"), spin: true }
				case "offline":
					return { title: title("Lost connection"), text: p.reason ?? t(h, "computer.thisViewCanT"), spin: false }
				case "ended":
					return { title: title("Session ended"), text: p.reason, spin: false }
				default:
					return source === null ? { title: t(h, "computer.nothingOnScreenYet"), text: p.reason, spin: false } : undefined
			}
		})()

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
								h.span.attrs(sx(styles.live)).children(h.span.attrs(sx(styles.liveDot)), t(h, "computer.recording")),
								recording.endsAt !== undefined &&
									h.span.children(...tParts(h, "computer.stopsAtTime", { time: h.time.attrs({ datetime: recording.endsAt }).children(formatDateTime(recording.endsAt, where)) })),
							),
					recording !== undefined &&
						recording.state === "processing" &&
						h.span.attrs(sx(styles.rec)).children(recording.note ?? t(h, "computer.processingTheRecording")),
					p.can.includes("record") &&
						recording?.state === "off" &&
						Button(h, { size: "sm" })
							.disabled(!canRecord(p, true))
							.on("click", ComputerViewMessage.ClickedStartRecording())
							.children(ButtonLabel(h, pending === "record", t(h, "computer.recordATask"), t(h, "computer.starting"))),
					p.can.includes("record") &&
						recording?.state === "recording" &&
						Button(h, { size: "sm", tone: "danger", emphasis: "soft" })
							.disabled(!canRecord(p, false))
							.on("click", ComputerViewMessage.ClickedStopRecording())
							.children(ButtonLabel(h, pending === "record", t(h, "computer.stopRecording"), t(h, "computer.stopping"))),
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
					p.href !== undefined && h.a.attrs({ href: p.href, target: "_blank", rel: "noopener", ...sx(styles.link) }).children(t(h, "computer.open")),
				),
			),
			refusalOf(p.outcome) !== null &&
				h.div.key("refusal").children(Callout(h, { tone: "danger" }, refusalOf(p.outcome) ?? "")),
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
								.attrs({ role: "group", "aria-label": t(h, "computer.address"), ...sx(styles.address) })
								.children(
									p.url.startsWith("https:") &&
										h.svg
											.attrs({
												width: "10",
												height: "10",
												viewBox: "0 0 10 10",
												role: "img",
												"aria-label": t(h, "computer.secureConnection"),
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
										p.state === "offline" &&
											p.can.includes("reconnect") &&
											Button(h, { size: "sm" })
												.disabled(!canReconnect(p))
												.on("click", ComputerViewMessage.ClickedReconnect())
												.children(ButtonLabel(h, pending === "reconnect", t(h, "computer.reconnect"), t(h, "computer.reconnecting"))),
									),
						),
					p.control === "offered" &&
						h.div
							.attrs({ role: "alert", ...sx(styles.banner, styles.bannerOffered) })
							.children(
								h.p
									.attrs(sx(styles.bannerText))
									.children(
										h.span.attrs(sx(styles.bannerStrong)).children(t(h, "computer.theAgentNeedsYou")),
										p.controlNote ?? t(h, "computer.takeOverToFinish"),
									),
								p.can.includes("take") &&
									Button(h, { size: "sm", tone: "primary" })
										.disabled(!canTake(p))
										.on("click", ComputerViewMessage.ClickedTakeControl())
										.children(pending === "take" ? t(h, "computer.takingOver") : t(h, "computer.takeOver")),
							),
					h.div
							.attrs({ role: "status", ...sx(liveRegion.quiet, styles.banner, styles.bannerPerson) })
							.children(
								p.control === "person" ? [h.p
									.attrs(sx(styles.bannerText))
									.children(
										h.span.attrs(sx(styles.bannerStrong)).children(t(h, "computer.youHaveControl")),
										p.controlNote ?? t(h, "computer.theAgentWaitsUntil"),
									),
								p.can.includes("return") &&
									Button(h, { size: "sm", tone: "primary" })
										.disabled(!canReturn(p))
										.on("click", ComputerViewMessage.ClickedReturnControl())
										.children(pending === "return" ? t(h, "computer.handingBack") : t(h, "computer.handBack"))] : null,
							),
					p.control === "agent" &&
						p.can.includes("take") &&
						running(p) &&
						h.div
							.attrs(sx(styles.banner))
							.children(
								h.p
									.attrs(sx(styles.bannerText, styles.overlayText))
									.children(t(h, "computer.youReWatchingTaking")),
								Button(h, { size: "sm" })
									.disabled(!canTake(p))
									.on("click", ComputerViewMessage.ClickedTakeControl())
									.children(pending === "take" ? t(h, "computer.takingControl") : t(h, "computer.takeControl")),
							),
				),
			ConfirmDialog(h, {
				open: model.confirmingTake || model.confirming !== null,
				title: takeShown ? t(h, "computer.takeControlFromThe") : (confirming?.confirm?.title ?? ""),
				description: takeShown
					? "The agent stops where it is until you hand control back."
					: (confirming?.confirm?.description ?? ""),
				confirmLabel: takeShown ? t(h, "computer.takeControl") : (confirming?.label ?? t(h, "computer.confirm")),
				onCancel: ComputerViewMessage.ClickedCancel(),
				onConfirm: takeShown ? ComputerViewMessage.ConfirmedTakeControl() : ComputerViewMessage.ConfirmedAction(),
			}),
		)
	},
})

// ---------------------------------------------------------------------------
// ComputerPreview: the screen as a thumbnail beside a conversation
// ---------------------------------------------------------------------------

// The small, always-there view of an agent's computer: what's on its screen now, a live dot while it
// works, its name under it, and the one control that matters, Take over or Hand back. Pressing the
// screen opens the full ComputerView. Use it in a side panel; ComputerView is the takeover.

const livePulse = stylex.keyframes({ "0%, 100%": { opacity: 1 }, "50%": { opacity: 0.35 } })

const previewStyles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.md, margin: 0, minWidth: 0 },
	frame: {
		position: "relative", display: "block", width: "100%", aspectRatio: "16 / 10", padding: 0, overflow: "hidden",
		borderWidth: 0, borderRadius: corner.card, backgroundColor: color.raised, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		cursor: "zoom-in", outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 2,
		transitionProperty: "transform", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		transform: { default: "none", ":active": `scale(calc((1 + ${motion.press}) / 2))` },
	},
	still: { cursor: "default" },
	image: { display: "block", width: "100%", height: "100%", objectFit: "cover", objectPosition: "top left" },
	blank: { display: "grid", placeItems: "center", height: "100%", color: color.faint, fontSize: font.xs },
	badge: {
		position: "absolute", top: space.sm, insetInlineStart: space.sm, display: "inline-flex", alignItems: "center", gap: space.xs,
		height: 20, paddingInline: space.sm, borderRadius: corner.pill, backgroundColor: "rgb(0 0 0 / 0.62)", color: "#fff",
		fontSize: font.xs, fontWeight: 500,
	},
	dot: { width: 6, height: 6, borderRadius: corner.pill, backgroundColor: "#4ade80",
		animationName: { default: livePulse, "@media (prefers-reduced-motion: reduce)": "none" }, animationDuration: "1.6s", animationIterationCount: "infinite" },
	personDot: { backgroundColor: "#fbbf24", animationName: "none" },
	caption: { margin: 0, color: color.muted, fontSize: font.sm, textAlign: "center", overflowWrap: "anywhere" },
	note: { margin: 0, color: color.fg, fontSize: font.sm, textAlign: "center", lineHeight: 1.45 },
	actions: { display: "flex", justifyContent: "center", gap: space.sm },
})

export interface ComputerPreviewOptions<M> {
	/** the latest frame of the screen; a quiet blank before there is one */
	readonly src: string | undefined
	/** what it is: "Chief of Staff's screen"; the caption and the image's description */
	readonly label: string
	/** the agent is working on it now: a live dot */
	readonly live: boolean
	/** who drives: the agent, the person, or the agent asking the person to take over */
	readonly control: ComputerControl
	/** why the agent asks for the person: "Sign in to the bank portal; I'll wait." */
	readonly note?: string
	/** opens the full view */
	readonly onOpen?: M
	readonly onTakeOver?: M
	readonly onHandBack?: M
	/** a control change is on its way */
	readonly busy?: boolean
}

/** An agent's screen as a thumbnail, with Take over and Hand back. */
export const ComputerPreview = <M>(h: Html.H<M>, options: ComputerPreviewOptions<M>) => {
	const person = options.control === "person"
	const screen = [
		options.src === undefined
			? h.span.attrs(sx(previewStyles.blank)).children(t(h, "computer.noScreenYet"))
			: h.img.attrs({ src: options.src, alt: options.label, ...sx(previewStyles.image) }),
		(options.live || person) && h.span.attrs(sx(previewStyles.badge)).children(
			h.span.attrs({ "aria-hidden": "true", ...sx(previewStyles.dot, person && previewStyles.personDot) }),
			person ? t(h, "computer.you") : t(h, "computer.live"),
		),
	]
	const busy = options.busy === true
	return h.figure.attrs(sx(previewStyles.root)).children(
		options.onOpen === undefined
			? h.div.attrs(sx(previewStyles.frame, previewStyles.still)).children(...screen)
			: h.button.attrs({ type: "button", "aria-label": t(h, "computer.openLabel", { label: options.label }), ...sx(previewStyles.frame) }).on("click", options.onOpen).children(...screen),
		h.figcaption.attrs(sx(previewStyles.caption)).children(options.label),
		h.p.attrs({ role: "status", ...sx(liveRegion.quiet, previewStyles.note) }).children((options.control === "offered" && options.note !== undefined) ? options.note : null),
		h.div.attrs(sx(previewStyles.actions)).children(
			person
				? options.onHandBack !== undefined && Button(h, { size: "sm", tone: "primary" }).disabled(busy).on("click", options.onHandBack).children(t(h, "computer.handBack"))
				: options.control !== "none" && options.onTakeOver !== undefined &&
					Button(h, options.control === "offered" ? { size: "sm", tone: "primary" } : { size: "sm" })
						.disabled(busy).on("click", options.onTakeOver).children(t(h, "computer.takeOver")),
		),
	)
}
