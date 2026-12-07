import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Actor } from "./domain/Actor.ts"
import { Outcome } from "./domain/Outcome.ts"
import { Can } from "./domain/Permission.ts"
import { formatTime } from "./domain/Time.ts"
import { ApprovalChoice, ApprovalField, ApprovalState, dismissChoice, primaryChoice } from "./domain/Approval.ts"
import { buttonStyle } from "./Button.ts"
import { Avatar } from "./Glyph.ts"
import { Kbd } from "./Kbd.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, space, stroke } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { approvalLabels } from "./locale/en/approval.ts"

const { t } = labels(approvalLabels)

// Approval: the question before a risky action runs. It shows the exact action (what, where, to
// whom, with what content), who asked, who may answer, the choices this product offers (allow
// once, always allow, not now, edit rule; approve and deny; approve and post...), when it expires,
// and once answered, the outcome and who answered.
//
// One card: a header (the tool's icon and the title, who asks under it), the arguments as a plain
// key and value grid, and one footer with the answer. Secondary choices are outline or ghost; only
// the main one is solid. While the card has focus, Escape picks the dismissing choice and ⌘↵ (Ctrl+↵)
// the main one, as the keycaps inside the buttons say.

export { ApprovalChoice, ApprovalField, ApprovalState, dismissChoice, primaryChoice }

const ApprovalMessage = UiSchema.TaggedEnum({
	ClickedChoice: { choice: Schema.String },
	PressedShortcut: { key: Schema.Literals(["escape", "mod+enter"]) },
})

export const ApprovalEvents = UiSchema.TaggedEnum({
	/** the person picked one of `choices`, by its id */
	RequestedPick: { choice: Schema.String },
})

const narrow = "@container approval (max-width: 380px)"
const styles = stylex.create({
	// one surface: header, arguments and footer, divided by a hairline rather than nested boxes
	card: {
		containerName: "approval",
		containerType: "inline-size",
		display: "flex",
		flexDirection: "column",
		minWidth: 0,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		// clip, not hidden: `hidden` makes the card a scroll container, whose automatic minimum height
		// is 0, so a grid or flex parent that runs out of room squeezes it to its borders
		overflow: "clip",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
	},
	pending: { borderColor: color.lineStrong, boxShadow: elevation.raised },
	header: { display: "flex", alignItems: "flex-start", gap: space.lg, padding: `${space.lg} ${space.xl}` },
	toolIcon: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: density.control,
		height: density.control,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.fg,
	},
	heading: { display: "flex", flexDirection: "column", gap: 2, minWidth: 0 },
	title: { margin: 0, fontSize: font.base, lineHeight: 1.4, fontWeight: 600, color: color.fg, letterSpacing: "-0.01em" },
	asker: { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: space.sm, rowGap: 2, minWidth: 0, fontSize: font.sm, color: color.muted },
	tool: { fontFamily: font.mono, fontVariantLigatures: "none", fontSize: font.xs, color: color.faint, overflowWrap: "anywhere" },
	// the arguments: labels and values side by side, no well around them
	fields: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(4.5rem, max-content) minmax(0, 1fr)", [narrow]: "minmax(0, 1fr)" },
		columnGap: space.xl,
		rowGap: { default: space.sm, [narrow]: 2 },
		margin: 0,
		paddingBlockStart: 0,
		paddingBlockEnd: space.lg,
		paddingInlineEnd: space.xl,
		paddingInlineStart: { default: `calc(${space.xl} + 32px + ${space.lg})`, [narrow]: space.xl },
	},
	dt: { fontSize: font.sm, lineHeight: 1.5, color: color.faint },
	dd: { margin: 0, marginBlockEnd: { default: 0, [narrow]: { default: space.sm, ":last-child": 0 } }, fontSize: font.sm, lineHeight: 1.5, color: color.fg, overflowWrap: "anywhere", minWidth: 0 },
	code: {
		margin: 0,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		fontFamily: font.mono,
		fontVariantLigatures: "none",
		fontSize: font.xs,
		lineHeight: 1.55,
		whiteSpace: "pre-wrap",
		maxHeight: 200,
		overflow: "auto",
		overscrollBehavior: "contain",
	},
	long: { whiteSpace: "pre-wrap" },
	footer: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.sm,
		minHeight: 32,
		padding: `${space.md} ${space.xl}`,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		backgroundColor: color.raised,
	},
	note: { fontSize: font.sm, color: color.faint },
	refusal: { flexBasis: "100%", margin: 0, fontSize: font.sm, color: color.danger, overflowWrap: "anywhere" },
	outcome: { display: "inline-flex", alignItems: "baseline", gap: space.sm, fontSize: font.sm, color: color.muted },
	// on the first line when the outcome wraps
	dot: { flexShrink: 0, width: 6, height: 6, borderRadius: corner.pill, backgroundColor: color.faint, transform: "translateY(-1px)" },
	approved: { backgroundColor: color.success },
	buttons: { display: "flex", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center", gap: space.sm, marginInlineStart: "auto", width: { default: "auto", [narrow]: "100%" } },
	choice: { gap: space.sm, flexGrow: { default: 0, [narrow]: 1 }, minBlockSize: { default: null, "@media (pointer: coarse)": density.control } },
	// a keycap inside a button: quieter than the label, and gone where there's no keyboard
	cap: { opacity: 0.75, display: { default: "inline-flex", "@media (hover: none)": "none" } },
})

const ToolIcon = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({
			d: "M10.1 2.6a3.4 3.4 0 0 0-4.3 4.3L2.6 10.1a1.4 1.4 0 0 0 2 2l3.3-3.2a3.4 3.4 0 0 0 4.3-4.3l-2 2-1.7-.4-.4-1.7 2-2Z",
			stroke: "currentColor",
			"stroke-width": "1.4",
			"stroke-linejoin": "round",
		}),
	)

type ApprovalProps = {
	readonly id: string
	readonly title: string
	readonly digest: string
	readonly choices: ReadonlyArray<{ readonly id: string; readonly label: string }>
	readonly fields: ReadonlyArray<{ readonly label: string; readonly value: string }>
	readonly can: ReadonlyArray<"answer">
	readonly state: typeof ApprovalState.Type
	readonly outcome?: Outcome | null | undefined
}

/** The answer is on its way: the app passed a pending outcome for this approval's id. */
const sending = (props: ApprovalProps) => props.outcome?._tag === "Pending" && props.outcome.request === props.id
/** The app couldn't take the answer: why, to show under the buttons. */
const refusalOf = (props: ApprovalProps) =>
	props.outcome?._tag === "Refused" && props.outcome.request === props.id && props.state._tag === "Pending" ? props.outcome.reason : null
const answerable = (props: ApprovalProps) => props.can.includes("answer") && props.state._tag === "Pending" && !sending(props)

/**
 * Agents may answer an approval only where the app's allow list says so, and always by naming the
 * action's digest, so an answer can't land on a different action than the one they read.
 */
const ApprovalAgent = Agent.contract({
	component: "Approval",
	message: ApprovalMessage,
	id: (props: ApprovalProps) => `approval:${props.id}`,
	label: (_model: { readonly chosen: string | null }, props) => props.title,
	snapshot: {
		schema: Schema.Struct({
			title: Schema.String,
			state: Schema.String,
			choices: Schema.Array(Schema.String),
			fields: Schema.Array(Schema.String),
			sending: Schema.Boolean,
			refused: Schema.NullOr(Schema.String),
		}),
		from: (_model, props) => ({
			title: props.title,
			state: props.state._tag,
			choices: props.choices.map((c) => c.id),
			fields: props.fields.map((f) => `${f.label}: ${f.value.length > 160 ? `${f.value.slice(0, 159)}…` : f.value}`),
			sending: sending(props),
			refused: refusalOf(props),
		}),
	},
	choices: (_model, props) => props.choices.map((c) => ({ value: c.id, label: c.label })),
	actions: {
		ClickedChoice: {
			description: "Answer the approval with one of its choices (see page_query)",
			consequential: true,
			target: (_model, props) => ({ digest: props.digest }),
			enabled: (_model, props) => answerable(props),
			check: (_model, props, message: { readonly choice: string }) =>
				props.choices.some((c) => c.id === message.choice)
					? undefined
					: `${message.choice} isn't one of this approval's choices.`,
		},
	},
})

export const Approval = Html.component({
	name: "Approval",
	props: Schema.Struct({
		/** identifies the request, for agents and for the outcome */
		id: Schema.String,
		/** what will happen, as a sentence: "Send this email to finance@example.com" */
		title: Schema.String,
		/** the exact action: where, to whom, with what content */
		fields: Schema.Array(ApprovalField),
		/** identifies this exact action (operation, target, payload); an answer applies only to it */
		digest: Schema.String,
		/** who asked: the agent (or person) that wants to take the action */
		actor: Actor,
		/** the tool it would call, shown small under the title: "issues.update" */
		tool: Schema.optional(Schema.String),
		/** the answers to offer, such as Allow once and Deny; one may be primary */
		choices: Schema.Array(ApprovalChoice),
		/** "answer" when this person may answer; without it, `whoMayAnswer` says who can */
		can: Can(["answer"]),
		/** shown to people who can't answer: "Only workspace admins can approve this." */
		whoMayAnswer: Schema.optional(Schema.String),
		/** already formatted: "Expires in 30 minutes" */
		expires: Schema.optional(Schema.String),
		/** whether the request is pending, answered (with the choice and who made it), expired or retired */
		state: ApprovalState,
		/** ⌘ on a Mac, Ctrl elsewhere, for the keycaps; true by default */
		mac: Schema.optional(Schema.Boolean),
		/** formats the answer's ISO time; the reader's own when left out */
		locale: Schema.optional(Schema.String),
		/** the time zone for the answer's time; the reader's own when left out */
		timeZone: Schema.optional(Schema.String),
		/**
		 * The app's answer to `RequestedPick`, by this approval's `id`. Pending holds the buttons while the answer
		 * travels; Refused shows the reason and lets the person answer again. Accepted needs nothing:
		 * pass the new `state`.
		 */
		outcome: Schema.optional(Schema.NullOr(Outcome)),
	}),
	/** the choice last sent, to mark while it travels */
	model: Schema.Struct({ chosen: Schema.NullOr(Schema.String) }),
	message: ApprovalMessage,
	events: ApprovalEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ chosen: null }),
	subscriptions: ($) => [ApprovalAgent($)],
	update: {
		// a second press while the first answer travels does nothing
		ClickedChoice: ($, { choice }) =>
			answerable($.props) && $.props.choices.some((c) => c.id === choice)
				? $.evolve({ chosen: choice }).emit(ApprovalEvents.RequestedPick({ choice }))
				: $.model,
		PressedShortcut: ($, { key }) => {
			if (!answerable($.props)) return $.model
			const choice = key === "escape" ? dismissChoice($.props.choices) : primaryChoice($.props.choices)
			return choice === undefined ? $.model : $.evolve({ chosen: choice.id }).emit(ApprovalEvents.RequestedPick({ choice: choice.id }))
		},
	},
	view: (h, model) => {
		const { title, fields, actor, choices, whoMayAnswer, expires, state } = h.props
		const canAnswer = h.props.can.includes("answer")
		const pending = state._tag === "Pending"
		const busy = sending(h.props)
		const refusal = refusalOf(h.props)
		// while an answer travels the buttons stay, held, so nothing jumps
		const answerable = pending && canAnswer
		const primary = primaryChoice(choices)
		const dismiss = dismissChoice(choices)
		const mac = h.props.mac ?? true
		const modEnter = mac ? "Meta+Enter" : "Control+Enter"
		const answeredLabel =
			state._tag === "Answered"
				? (choices.find((c) => c.id === state.choice)?.answered ?? choices.find((c) => c.id === state.choice)?.label ?? state.choice)
				: null
		const shortcutOf = (c: ApprovalChoice) => (c.id === primary?.id ? "mod+enter" : c.id === dismiss?.id ? "esc" : null)
		const keyshortcuts = [dismiss !== undefined ? "Escape" : null, primary !== undefined ? modEnter : null].filter((k) => k !== null).join(" ")
		return h.section
			.attrs({
				"aria-label": t(h, "approval.approvalTitle", { title }),
				tabindex: answerable ? "-1" : undefined,
				"aria-keyshortcuts": answerable && keyshortcuts !== "" ? keyshortcuts : undefined,
				...sx(styles.card, pending && styles.pending),
			})
			.on(
				"keydown",
				({ key, meta, ctrl, composing }) =>
					!answerable || composing
						? undefined
						: key === "Escape" && dismiss !== undefined
							? ApprovalMessage.PressedShortcut({ key: "escape" })
							: key === "Enter" && (meta || ctrl) && primary !== undefined
								? ApprovalMessage.PressedShortcut({ key: "mod+enter" })
								: undefined,
				{ preventDefault: true },
			)
			.children(
				h.header.attrs(sx(styles.header)).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.toolIcon) }).children(ToolIcon(h)),
					h.div.attrs(sx(styles.heading)).children(
						h.h3.attrs(sx(styles.title)).children(title),
						h.div.attrs(sx(styles.asker)).children(
							Avatar(h, { id: actor.id, name: actor.name, agent: actor.kind !== "person" }, 16),
							h.span.children(t(h, "approval.nameWantsTo", { name: actor.name })),
							h.props.tool !== undefined && h.code.attrs(sx(styles.tool)).children(h.props.tool),
						),
					),
				),
				fields.length > 0 &&
					h.dl.attrs(sx(styles.fields)).children(
						...fields.flatMap((f) => [
							h.dt.attrs(sx(styles.dt)).children(f.label),
							h.dd
								.attrs(sx(styles.dd))
								.children(
									f.kind === "code"
										? h.pre.attrs({ dir: "auto", ...sx(styles.code) }).children(f.value)
										: h.span.attrs(sx(f.kind === "long" && styles.long)).children(f.value),
								),
						]),
					),
				h.div.attrs({ role: "status", ...sx(styles.footer) }).children(
					pending && expires !== undefined && h.span.attrs(sx(styles.note)).children(expires),
					pending && !canAnswer && h.span.attrs(sx(styles.note)).children(whoMayAnswer ?? t(h, "approval.someoneElseAnswersThis")),
					state._tag === "Answered" &&
						h.span
							.attrs(sx(styles.outcome))
							.children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, state.choice === primary?.id && styles.approved) }),
								`${answeredLabel} · ${state.actor.name}${state.at.trim() === "" ? "" : ` · ${formatTime(state.at, h.props)}`}`,
							),
					state._tag === "Expired" && h.span.attrs(sx(styles.outcome)).children(t(h, "approval.expiredWithoutAnAnswer")),
					state._tag === "Retired" && h.span.attrs(sx(styles.outcome)).children(state.reason),
					refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
					// secondary choices first, the main one last at the right edge
					answerable &&
						h.div.attrs(sx(styles.buttons)).children(
							[...choices.filter((c) => c.primary !== true), ...choices.filter((c) => c.primary === true)].map((c) => {
								const shortcut = shortcutOf(c)
								return h.button
									.key(c.id)
									.attrs({
										type: "button",
										"aria-keyshortcuts": shortcut === null ? undefined : shortcut === "esc" ? "Escape" : modEnter,
										...sx(
											...buttonStyle({
												size: "sm",
												tone: c.tone ?? (c.primary === true ? "primary" : "neutral"),
												emphasis: c.primary === true ? "solid" : c.id === dismiss?.id ? "outline" : "ghost",
												style: styles.choice,
											}),
										),
									})
									.attrs({ "aria-busy": busy && model.chosen === c.id ? "true" : undefined })
									.disabled(busy)
									.on("click", ApprovalMessage.ClickedChoice({ choice: c.id }))
									.children(busy && model.chosen === c.id ? `${c.label}…` : c.label, !busy && shortcut !== null && h.span.attrs({ "aria-hidden": "true", ...sx(styles.cap) }).children(Kbd(h, shortcut, { size: "sm", mac, tone: "inherit" })))
							}),
						),
				),
			)
	},
})
