import { Subscription, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema, Stream } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { makeRequestNonce } from "./RequestNonce.ts"

// K-COMPOSER: where a person writes to an agent. Enter sends, Shift+Enter starts a new line. While the
// agent is busy, a message is queued instead (where the product queues). When the person can't send
// (a usage limit, no access), the composer says why instead of failing on send.

/** The app reports whether it accepted a correlated send request. */
export const ComposerSubmissionOutcome = Schema.Struct({
	request: Schema.String,
	refused: Schema.NullOr(Schema.String),
})
export type ComposerSubmissionOutcome = typeof ComposerSubmissionOutcome.Type

const ComposerMessage = UiSchema.TaggedEnum({
	ChangedDraft: { text: Schema.String },
	ChangedMode: { mode: Schema.String },
	SubmittedDraft: {},
	SettledSubmission: { outcome: ComposerSubmissionOutcome },
	PickedFiles: { names: Schema.Array(Schema.String) },
})

/** What the composer asks of the app. */
export const ComposerEvents = UiSchema.TaggedEnum({
	Sent: {
		text: Schema.String,
		mode: Schema.NullOr(Schema.String),
		queued: Schema.Boolean,
		request: Schema.optional(Schema.String),
	},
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
	progress: { fontSize: font.sm, color: color.muted },
	refusal: { margin: 0, fontSize: font.sm, color: color.danger },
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

const ComposerModel = Schema.Struct({
	draft: Schema.String,
	mode: Schema.NullOr(Schema.String),
	files: Schema.Array(Schema.String),
	submission: Schema.optional(Schema.Struct({
		nonce: Schema.String,
		sequence: Schema.Number,
		request: Schema.NullOr(Schema.String),
		refusal: Schema.NullOr(Schema.String),
		accepted: Schema.NullOr(Schema.String),
	})),
})
type ComposerModel = typeof ComposerModel.Type

const initializeSubmission = () => ({ nonce: makeRequestNonce(), sequence: 0, request: null, refusal: null, accepted: null })
const isSending = (model: ComposerModel) => model.submission?.request != null
const canSubmit = (model: ComposerModel, props: ComposerProps) =>
	(props.disabledReason ?? null) === null && !isSending(model) && model.draft.trim() !== ""

const ComposerSnapshot = Schema.Struct({
	draft: Schema.String,
	busy: Schema.Boolean,
	disabledReason: Schema.NullOr(Schema.String),
	sending: Schema.optional(Schema.Boolean),
	refusal: Schema.optional(Schema.String),
})

/** Agents write a message and send it, as a person would. */
const ComposerAgent = Agent.contract<ComposerModel, ComposerProps, typeof ComposerMessage.Type, typeof ComposerSnapshot.Type>({
	component: "Composer",
	message: ComposerMessage,
	id: (props) => props.agentId ?? `composer:${props.label}`,
	label: (_model, props) => props.label,
	snapshot: {
		schema: ComposerSnapshot,
		from: (model, props) => ({
			draft: model.draft,
			busy: props.busy === true,
			disabledReason: props.disabledReason ?? null,
			sending: model.submission === undefined ? undefined : isSending(model),
			refusal: model.submission?.refusal ?? undefined,
		}),
	},
	actions: {
		ChangedDraft: {
			description: "Write the message (replaces the draft)",
			enabled: (model, props) => (props.disabledReason ?? null) === null && !isSending(model),
		},
		SubmittedDraft: {
			description: "Send the draft",
			enabled: canSubmit,
			settled: (model) => !isSending(model),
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
		/** Pass null on the first mount to retain the draft until the app reports a matching result. */
		submissionOutcome: Schema.optional(Schema.NullOr(ComposerSubmissionOutcome)),
	}),
	model: ComposerModel,
	message: ComposerMessage,
	events: ComposerEvents,
	restore: (model, props) => ({
		...model,
		submission: props.submissionOutcome === undefined ? undefined : initializeSubmission(),
	}),
}).make({
	init: ($) => ({
		draft: "",
		mode: $.props.modes?.[0]?.id ?? null,
		files: [],
		submission: $.props.submissionOutcome === undefined ? undefined : initializeSubmission(),
	}),
	subscriptions: ($) => {
		const outcome = $.props.submissionOutcome
		return [
			ComposerAgent($),
			outcome != null && outcome.request === $.model.submission?.request &&
				Subscription.make("composer-submission", outcome.request, () =>
					Stream.make(ComposerMessage.SettledSubmission({ outcome })),
				),
		]
	},
	update: {
		ChangedDraft: ($, { text }) => isSending($.model) ? $.model : $.evolve({ draft: text }),
		ChangedMode: ($, { mode }) => isSending($.model) ? $.model : $.evolve({ mode }),
		PickedFiles: ($, { names }) => isSending($.model) ? $.model : $.evolve({ files: names }).emit(ComposerEvents.Attached({ names })),
		SubmittedDraft: ($) => {
			if (!canSubmit($.model, $.props)) return $.model
			const { draft, mode, submission } = $.model
			const sent = { text: draft.trim(), mode, queued: $.props.busy === true }
			if (submission === undefined) {
				return $.evolve({ draft: "", files: [] }).emit(ComposerEvents.Sent(sent))
			}
			const request = `${submission.nonce}.${submission.sequence}`
			return $.evolve({
				submission: { ...submission, sequence: submission.sequence + 1, request, refusal: null },
			}).emit(ComposerEvents.Sent({ ...sent, request }))
		},
		SettledSubmission: ($, { outcome }) => {
			const { submission } = $.model
			if (submission?.request !== outcome.request) return $.model
			const settled = { ...submission, request: null, refusal: outcome.refused }
			return outcome.refused === null
				? $.evolve({ draft: "", files: [], submission: { ...settled, accepted: outcome.request } })
				: $.evolve({ submission: settled })
		},
	},
	view: (h, model) => {
		const blocked = (h.props.disabledReason ?? null) !== null
		const sending = isSending(model)
		const refusal = model.submission?.refusal
		return h.form
			.attrs({ "aria-label": h.props.label, ...sx(styles.composer) })
			.on("submit", ComposerMessage.SubmittedDraft())
			.children(
				h.textarea.key("draft")
					.attrs({
						"aria-label": h.props.label,
						placeholder: h.props.placeholder ?? "Write a message…",
						rows: "2",
						readonly: sending ? "" : undefined,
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
				refusal != null && h.p.key("refusal").attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
				h.div.key("actions").attrs(sx(styles.row)).children(
					(h.props.modes?.length ?? 0) > 1 &&
						h.select
							.attrs({ "aria-label": "Mode", ...sx(styles.select) })
							.disabled(sending)
							.value(model.mode ?? "")
							.on("change", ({ value }) => ComposerMessage.ChangedMode({ mode: value }))
							.children(...(h.props.modes ?? []).map((m) => h.option.attrs({ value: m.id }).children(m.label))),
					h.props.attachments === true &&
						h.input.key(model.submission?.accepted ?? "attachments")
							.attrs({ type: "file", multiple: "", "aria-label": "Attach files", ...sx(styles.file) })
							.disabled(sending)
							.on("change", ({ files }) => ComposerMessage.PickedFiles({ names: files.map((f) => f.name) })),
					blocked && h.span.attrs({ role: "status", ...sx(styles.reason) }).children(h.props.disabledReason ?? ""),
					sending && h.span.key("progress").attrs({ role: "status", ...sx(styles.progress) })
						.children(h.props.busy === true ? "Queuing…" : "Sending…"),
					h.span.attrs(sx(styles.spacer)),
					h.button.key("send")
						.attrs({
							type: "submit",
							"aria-label": h.props.busy === true ? "Queue" : "Send",
							title: h.props.busy === true ? "Queue" : "Send",
							"aria-disabled": sending ? "true" : undefined,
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
