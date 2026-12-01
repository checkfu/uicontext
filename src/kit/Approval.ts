import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { Avatar } from "../Glyph.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, shadow, space } from "../tokens.stylex.ts"
import { Tone } from "../variants.ts"

// K-APPROVAL: the question before a risky action runs. It shows the exact action (what, where, to
// whom, with what content), who asked, who may answer, the choices this product offers (allow
// once, always allow, not now, edit rule; approve and deny; approve and post...), when it expires,
// and once answered, the outcome and who answered.

export const ApprovalField = Schema.Struct({
	label: Schema.String,
	value: Schema.String,
	/** "code" for payloads and commands, "long" for message bodies */
	kind: Schema.optional(Schema.Literals(["text", "code", "long"])),
})

export const ApprovalChoice = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	tone: Schema.optional(Tone),
	/** the main choice is solid; others are outlined */
	primary: Schema.optional(Schema.Boolean),
})

export const ApprovalState = Schema.Union([
	Schema.TaggedStruct("Pending", {}),
	Schema.TaggedStruct("Answered", { choice: Schema.String, by: Schema.String, at: Schema.String }),
	Schema.TaggedStruct("Expired", {}),
	/** the step ended another way (stopped, superseded) */
	Schema.TaggedStruct("Retired", { reason: Schema.String }),
])

const ApprovalMessage = UiSchema.TaggedEnum({ ClickedChoice: { choice: Schema.String } })

export const ApprovalEvents = UiSchema.TaggedEnum({ Chose: { choice: Schema.String } })

const narrow = "@container (max-width: 320px)"
const styles = stylex.create({
	// a lifted white card; the exact action sits in a gray well, the answer buttons sit bottom right
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.lg,
		padding: space.xl,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: shadow.md,
	},
	settled: { boxShadow: "none", backgroundColor: color.panel },
	heading: { display: "flex", flexDirection: "column", gap: space.xs },
	head: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted },
	title: { margin: 0, fontSize: font.base, fontWeight: 600, color: color.fg, letterSpacing: "-0.01em" },
	// in a narrow column (a side panel), each label sits above its value instead of squeezing it
	fieldsBox: { containerType: "inline-size", minWidth: 0 },
	fields: {
		display: "grid",
		gridTemplateColumns: { default: "max-content 1fr", [narrow]: "minmax(0, 1fr)" },
		gap: { default: `${space.sm} ${space.xl}`, [narrow]: `2px 0` },
		margin: 0,
		padding: `${space.md} ${space.lg}`,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
	},
	dt: { fontSize: font.sm, color: color.muted },
	dd: { margin: 0, marginBlockEnd: { default: 0, [narrow]: { default: space.sm, ":last-child": 0 } }, fontSize: font.sm, color: color.fg, overflowWrap: "anywhere", minWidth: 0 },
	code: {
		margin: 0,
		padding: space.sm,
		borderRadius: radius.sm,
		backgroundColor: color.panel,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		fontFamily: font.mono,
		fontSize: font.xs,
		whiteSpace: "pre-wrap",
		maxHeight: 200,
		overflow: "auto",
	},
	long: { whiteSpace: "pre-wrap" },
	footer: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	spacer: { flexGrow: 1 },
	note: { fontSize: font.sm, color: color.faint },
	outcome: { display: "inline-flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted },
	dot: { width: 6, height: 6, borderRadius: radius.full, backgroundColor: color.faint },
})

type ApprovalProps = {
	readonly id: string
	readonly title: string
	readonly digest: string
	readonly choices: ReadonlyArray<{ readonly id: string; readonly label: string }>
	readonly canAnswer: boolean
	readonly state: typeof ApprovalState.Type
}

/**
 * Agents may answer an approval only where the app's allow list says so, and always by naming the
 * action's digest, so an answer can't land on a different action than the one they read.
 */
const ApprovalAgent = Agent.contract({
	component: "Approval",
	message: ApprovalMessage,
	id: (props: ApprovalProps) => `approval:${props.id}`,
	label: (_model: Record<string, never>, props) => props.title,
	snapshot: {
		schema: Schema.Struct({ title: Schema.String, state: Schema.String, choices: Schema.Array(Schema.String) }),
		from: (_model, props) => ({ title: props.title, state: props.state._tag, choices: props.choices.map((c) => c.id) }),
	},
	choices: (_model, props) => props.choices.map((c) => ({ value: c.id, label: c.label })),
	actions: {
		ClickedChoice: {
			description: "Answer the approval with one of its choices (see page_query)",
			consequential: true,
			target: (_model, props) => ({ digest: props.digest }),
			enabled: (_model, props) => props.canAnswer && props.state._tag === "Pending",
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
		id: Schema.String,
		/** what will happen, as a sentence: "Send this email to finance@example.com" */
		title: Schema.String,
		/** the exact action: where, to whom, with what content */
		fields: Schema.Array(ApprovalField),
		/** identifies this exact action (operation, target, payload); an answer applies only to it */
		digest: Schema.String,
		requester: Schema.Struct({ id: Schema.String, name: Schema.String, agent: Schema.optional(Schema.Boolean) }),
		choices: Schema.Array(ApprovalChoice),
		/** whether this person may answer; if not, `whoMayAnswer` says who can */
		canAnswer: Schema.Boolean,
		whoMayAnswer: Schema.optional(Schema.String),
		/** already formatted: "Expires in 30 minutes" */
		expires: Schema.optional(Schema.String),
		state: ApprovalState,
	}),
	model: Schema.Struct({}),
	message: ApprovalMessage,
	events: ApprovalEvents,
}).make({
	init: () => ({}),
	subscriptions: ($) => [ApprovalAgent($)],
	update: {
		ClickedChoice: ($, { choice }) =>
			$.props.canAnswer && $.props.state._tag === "Pending" && $.props.choices.some((c) => c.id === choice)
				? $.emit(ApprovalEvents.Chose({ choice }))
				: $.model,
	},
	view: (h) => {
		const { title, fields, requester, choices, canAnswer, whoMayAnswer, expires, state } = h.props
		const pending = state._tag === "Pending"
		const answeredLabel =
			state._tag === "Answered" ? (choices.find((c) => c.id === state.choice)?.label ?? state.choice) : null
		return h.section
			.attrs({ "aria-label": `Approval: ${title}`, ...sx(styles.card, !pending && styles.settled) })
			.children(
				h.div.attrs(sx(styles.heading)).children(
					h.div
						.attrs(sx(styles.head))
						.children(
							Avatar(h, { id: requester.id, name: requester.name, agent: requester.agent === true }, 18),
							`${requester.name} wants to`,
						),
					h.h3.attrs(sx(styles.title)).children(title),
				),
				fields.length > 0 &&
					h.div.attrs(sx(styles.fieldsBox)).children(h.dl
						.attrs(sx(styles.fields))
						.children(
							...fields.flatMap((f) => [
								h.dt.attrs(sx(styles.dt)).children(f.label),
								h.dd
									.attrs(sx(styles.dd))
									.children(
										f.kind === "code"
											? h.pre.attrs(sx(styles.code)).children(f.value)
											: h.span.attrs(sx(f.kind === "long" && styles.long)).children(f.value),
									),
							]),
						)),
				h.div.attrs({ role: "status", ...sx(styles.footer) }).children(
					pending && expires !== undefined && h.span.attrs(sx(styles.note)).children(expires),
					pending && !canAnswer && h.span.attrs(sx(styles.note)).children(whoMayAnswer ?? "Someone else answers this."),
					state._tag === "Answered" &&
						h.span
							.attrs(sx(styles.outcome))
							.children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }),
								`${answeredLabel} · ${state.by}${state.at.trim() === "" ? "" : ` · ${state.at}`}`,
							),
					state._tag === "Expired" && h.span.attrs(sx(styles.outcome)).children("Expired without an answer"),
					state._tag === "Retired" && h.span.attrs(sx(styles.outcome)).children(state.reason),
					h.span.attrs(sx(styles.spacer)),
					// secondary choices first, the main one last at the right edge
					pending &&
						canAnswer &&
						[...choices.filter((c) => c.primary !== true), ...choices.filter((c) => c.primary === true)].map((c) =>
							h.button
								.key(c.id)
								.attrs({
									type: "button",
									...sx(
										...buttonStyle({
											size: "sm",
											tone: c.tone ?? (c.primary === true ? "primary" : "neutral"),
											emphasis: c.primary === true ? "solid" : "soft",
										}),
									),
								})
								.on("click", ApprovalMessage.ClickedChoice({ choice: c.id }))
								.children(c.label),
						),
				),
			)
	},
})
