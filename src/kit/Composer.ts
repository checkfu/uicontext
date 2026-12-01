import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"

// K-COMPOSER: where a person writes to an agent. Enter sends, Shift+Enter starts a new line. While the
// agent is busy, a message is queued instead (where the product queues). When the person can't send
// (a usage limit, no access), the composer says why instead of failing on send.

const ComposerMessage = UiSchema.TaggedEnum({
	ChangedDraft: { text: Schema.String },
	ChangedMode: { mode: Schema.String },
	SubmittedDraft: {},
	PickedFiles: { names: Schema.Array(Schema.String) },
})

/** What the composer asks of the app. */
export const ComposerEvents = UiSchema.TaggedEnum({
	Sent: { text: Schema.String, mode: Schema.NullOr(Schema.String), queued: Schema.Boolean },
	Attached: { names: Schema.Array(Schema.String) },
})

const styles = stylex.create({
	// one white surface with a hairline and a soft drop; focus darkens the hairline and adds a halo
	composer: {
		display: "flex",
		flexDirection: "column",
		gap: space.xs,
		padding: space.md,
		borderRadius: radius.xl,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.lineStrong, ":focus-within": color.controlLine },
		backgroundColor: color.panel,
		boxShadow: {
			default: shadow.sm,
			":focus-within": `0 0 0 3px color-mix(in srgb, ${color.fg} 6%, transparent)`,
		},
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.base,
	},
	textarea: {
		boxSizing: "border-box",
		width: "100%",
		minHeight: 44,
		maxHeight: 240,
		borderWidth: 0,
		paddingBlock: space.xs,
		paddingInline: space.sm,
		resize: "none",
		fieldSizing: "content",
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		lineHeight: 1.5,
		outline: "none",
		"::placeholder": { color: color.faint },
	},
	row: { display: "flex", alignItems: "center", gap: space.sm, minHeight: 32 },
	spacer: { flexGrow: 1 },
	reason: { fontSize: font.sm, color: color.warning },
	select: {
		height: 28,
		paddingInline: space.sm,
		borderRadius: radius.full,
		borderWidth: 0,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
	},
	file: { fontSize: font.sm, color: color.muted },
	// a round ink button with an arrow, the shape people know from chat apps
	send: {
		width: 32,
		height: 32,
		paddingInline: 0,
		borderRadius: radius.full,
	},
	sendIcon: { display: "block", width: 16, height: 16 },
})

type ComposerProps = {
	readonly agentId?: string | undefined
	readonly label: string
	readonly placeholder?: string | undefined
	readonly busy?: boolean | undefined
	readonly disabledReason?: string | null | undefined
}

/** Agents write a message and send it, as a person would. */
const ComposerAgent = Agent.contract({
	component: "Composer",
	message: ComposerMessage,
	id: (props: ComposerProps) => props.agentId ?? `composer:${props.label}`,
	label: (_model: { readonly draft: string }, props) => props.label,
	snapshot: {
		schema: Schema.Struct({ draft: Schema.String, busy: Schema.Boolean, disabledReason: Schema.NullOr(Schema.String) }),
		from: (model, props) => ({
			draft: model.draft,
			busy: props.busy === true,
			disabledReason: props.disabledReason ?? null,
		}),
	},
	actions: {
		ChangedDraft: {
			description: "Write the message (replaces the draft)",
			enabled: (_m, props) => (props.disabledReason ?? null) === null,
		},
		SubmittedDraft: {
			description: "Send the draft",
			enabled: (model, props) => (props.disabledReason ?? null) === null && model.draft.trim() !== "",
		},
	},
})

export const Composer = Html.component({
	name: "Composer",
	props: Schema.Struct({
		agentId: Schema.optional(Schema.String),
		/** the field's accessible name: "Message the agent" */
		label: Schema.String,
		placeholder: Schema.optional(Schema.String),
		/** the agent is working: sending queues the message */
		busy: Schema.optional(Schema.Boolean),
		/** why the person can't send right now ("You've used this week's limit"), or null */
		disabledReason: Schema.optional(Schema.NullOr(Schema.String)),
		/** modes or models to pick from ("Agent", "Ask"); the first is the default */
		modes: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String }))),
		/** let the person attach files */
		attachments: Schema.optional(Schema.Boolean),
	}),
	model: Schema.Struct({
		draft: Schema.String,
		mode: Schema.NullOr(Schema.String),
		files: Schema.Array(Schema.String),
	}),
	message: ComposerMessage,
	events: ComposerEvents,
}).make({
	init: ($) => ({ draft: "", mode: $.props.modes?.[0]?.id ?? null, files: [] }),
	subscriptions: ($) => [ComposerAgent($)],
	update: {
		ChangedDraft: ($, { text }) => $.evolve({ draft: text }),
		ChangedMode: ($, { mode }) => $.evolve({ mode }),
		PickedFiles: ($, { names }) => $.evolve({ files: names }).emit(ComposerEvents.Attached({ names })),
		SubmittedDraft: ($) => {
			const text = $.model.draft.trim()
			if (text === "" || ($.props.disabledReason ?? null) !== null) return $.model
			return $.evolve({ draft: "", files: [] }).emit(
				ComposerEvents.Sent({ text, mode: $.model.mode, queued: $.props.busy === true }),
			)
		},
	},
	view: (h, model) => {
		const blocked = (h.props.disabledReason ?? null) !== null
		return h.form
			.attrs({ "aria-label": h.props.label, ...sx(styles.composer) })
			.on("submit", ComposerMessage.SubmittedDraft())
			.children(
				h.textarea
					.attrs({
						"aria-label": h.props.label,
						placeholder: h.props.placeholder ?? "Write a message…",
						rows: "2",
						...sx(styles.textarea),
					})
					.disabled(blocked)
					.value(model.draft)
					.on("input", ({ value }) => ComposerMessage.ChangedDraft({ text: value }))
					.on(
						"keydown",
						({ key, shift, composing }) => (!composing && key === "Enter" && !shift ? ComposerMessage.SubmittedDraft() : undefined),
						{ preventDefault: true },
					),
				h.div.attrs(sx(styles.row)).children(
					(h.props.modes?.length ?? 0) > 1 &&
						h.select
							.attrs({ "aria-label": "Mode", ...sx(styles.select) })
							.value(model.mode ?? "")
							.on("change", ({ value }) => ComposerMessage.ChangedMode({ mode: value }))
							.children(...(h.props.modes ?? []).map((m) => h.option.attrs({ value: m.id }).children(m.label))),
					h.props.attachments === true &&
						h.input
							.attrs({ type: "file", multiple: "", "aria-label": "Attach files", ...sx(styles.file) })
							.on("change", ({ files }) => ComposerMessage.PickedFiles({ names: files.map((f) => f.name) })),
					blocked && h.span.attrs({ role: "status", ...sx(styles.reason) }).children(h.props.disabledReason ?? ""),
					h.span.attrs(sx(styles.spacer)),
					h.button
						.attrs({
							type: "submit",
							"aria-label": h.props.busy === true ? "Queue" : "Send",
							title: h.props.busy === true ? "Queue" : "Send",
							...sx(...buttonStyle({ tone: "primary", style: styles.send })),
						})
						.disabled(blocked || model.draft.trim() === "")
						.children(
							h.svg
								.attrs({ viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.sendIcon) })
								.children(
									h.path.attrs({
										d: "M8 13V3M3.5 7.5 8 3l4.5 4.5",
										stroke: "currentColor",
										"stroke-width": "1.75",
										"stroke-linecap": "round",
										"stroke-linejoin": "round",
									}),
								),
						),
				),
			)
	},
})
