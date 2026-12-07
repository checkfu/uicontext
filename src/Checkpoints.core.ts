import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Checkpoint, newestFirst } from "./domain/Checkpoint.ts"
import { Outcome } from "./domain/Outcome.ts"
import { Can } from "./domain/Permission.ts"
import { labels } from "./locale/labels.ts"
import { checkpointsLabels } from "./locale/en/checkpoints.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

const { t } = labels(checkpointsLabels)

// Checkpoints: an agent's worktree as it stood after each turn, newest first. Restore puts the files
// back to one (it asks first, and later checkpoints stay, so a restore can be undone by restoring a
// later one); Fork starts new work from one. Both are requests the app answers with `outcome`. The
// browser draws it in Checkpoints.ts, a phone in native/Checkpoints.ts.

export { Checkpoint, newestFirst }

export const CheckpointsProps = /* @__PURE__ */ Schema.Struct({
	/** names the worktree in events, such as the workspace's id */
	id: Schema.String,
	/** in any order; the list shows the newest first */
	checkpoints: Schema.Array(Checkpoint),
	/** the checkpoint the files are at now; null when they match none */
	current: Schema.optional(Schema.NullOr(Schema.String)),
	/** the last turn didn't settle, so the files may differ from every checkpoint */
	dirty: Schema.optional(Schema.Boolean),
	/** why nothing can be restored or forked right now: "Stop the agent first." */
	blocked: Schema.optional(Schema.String),
	/** "restore" and "fork" offer those buttons */
	can: Can(["restore", "fork"]),
	/** the app's answer to the last request: "restore:<checkpoint>" or "fork:<checkpoint>" */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** "Checkpoints" by default */
	label: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
	timeZone: Schema.optional(Schema.String),
})
export type CheckpointsProps = typeof CheckpointsProps.Type

export const CheckpointsModel = /* @__PURE__ */ Schema.Struct({
	/** the checkpoint whose Restore is waiting for a yes */
	confirming: Schema.NullOr(Schema.String),
	/** the checkpoint whose Restore asked last, for focus to go back to when the question closes */
	asked: Schema.NullOr(Schema.String),
})
export type CheckpointsModel = typeof CheckpointsModel.Type

export const CheckpointsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedRestore: { checkpoint: Schema.String },
	ClickedConfirmRestore: {},
	ClickedCancelRestore: {},
	ClickedFork: { checkpoint: Schema.String },
})
export type CheckpointsMessage = typeof CheckpointsMessage.Type

export const CheckpointsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** put the files back to `checkpoint`; answer with outcome `restore:<checkpoint>` */
	RequestedRestore: { id: Schema.String, checkpoint: Schema.String },
	/** start new work from `checkpoint`; answer with outcome `fork:<checkpoint>` */
	RequestedFork: { id: Schema.String, checkpoint: Schema.String },
})

/** The request the app is still working on, if any: "restore:c3". */
export const pendingRequest = (props: CheckpointsProps) => (props.outcome?._tag === "Pending" ? props.outcome.request : null)

/** Why the app refused a request about this checkpoint, if it did. */
export const refusalFor = (props: CheckpointsProps, checkpoint: string) =>
	props.outcome?._tag === "Refused" && props.outcome.request.endsWith(`:${checkpoint}`) ? props.outcome.reason : null

/** The files can go back to `checkpoint`: allowed, not blocked, nothing in flight, and it isn't where they already are. */
export const canRestore = (props: CheckpointsProps, checkpoint: string) =>
	props.can.includes("restore") && props.blocked === undefined && pendingRequest(props) === null
	&& props.checkpoints.some((c) => c.id === checkpoint) && (checkpoint !== props.current || props.dirty === true)

/** Restore shows on this checkpoint's row: allowed, not blocked, and it isn't where the files already are. It may still wait on a request in flight. */
export const showsRestore = (props: CheckpointsProps, checkpoint: string) =>
	props.can.includes("restore") && props.blocked === undefined && (checkpoint !== props.current || props.dirty === true)

/** Fork shows on every row: allowed and not blocked. */
export const showsFork = (props: CheckpointsProps) => props.can.includes("fork") && props.blocked === undefined

/** New work can start from `checkpoint`. */
export const canFork = (props: CheckpointsProps, checkpoint: string) =>
	props.can.includes("fork") && props.blocked === undefined && pendingRequest(props) === null && props.checkpoints.some((c) => c.id === checkpoint)

/** The checkpoint's name: "Turn 3", or "Where the work began". */
export const checkpointName = (from: object, c: Checkpoint) => (c.turn === 0 ? t(from, "checkpoints.start") : t(from, "checkpoints.turn", { n: String(c.turn) }))

/** The sentence above the list: what the files are at, why nothing can be restored, or that they may differ. */
export const summaryOf = (from: object, props: CheckpointsProps) => {
	if (props.checkpoints.length === 0) return t(from, "checkpoints.none")
	if (props.blocked !== undefined) return props.blocked
	if (props.dirty === true) return t(from, "checkpoints.dirty")
	const current = props.checkpoints.find((c) => c.id === props.current)
	if (current === undefined) return null
	return current.turn === 0 ? t(from, "checkpoints.atStart") : t(from, "checkpoints.atTurn", { n: String(current.turn) })
}

/** What Restore asks before it runs. */
export const confirmText = (from: object, c: Checkpoint) =>
	c.turn === 0 ? t(from, "checkpoints.confirmStart") : t(from, "checkpoints.confirmTurn", { n: String(c.turn) })

const CheckpointsDefinition = /* @__PURE__ */ Component.define({
	name: "Checkpoints",
	props: CheckpointsProps,
	model: CheckpointsModel,
	message: CheckpointsMessage,
	events: CheckpointsEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: false,
})

/**
 * The checkpoints with no view: Restore asks before it goes, Fork goes at once, and nothing goes
 * while the app works on a request or `blocked` says why not. Hosts finish it with
 * `Html.component(CheckpointsLogic)` or `Native.component(CheckpointsLogic)`.
 */
export const CheckpointsLogic = /* @__PURE__ */ CheckpointsDefinition.logic({
	init: () => ({ confirming: null, asked: null }),
	update: ($, message) =>
		CheckpointsMessage.match(message, {
			ClickedRestore: ({ checkpoint }) => (canRestore($.props, checkpoint) ? $.evolve({ confirming: checkpoint, asked: checkpoint }) : $.model),
			ClickedCancelRestore: () => $.evolve({ confirming: null }),
			ClickedConfirmRestore: () => {
				const checkpoint = $.model.confirming
				return checkpoint !== null && canRestore($.props, checkpoint)
					? $.evolve({ confirming: null }).emit(CheckpointsEvents.RequestedRestore({ id: $.props.id, checkpoint }))
					: $.evolve({ confirming: null })
			},
			ClickedFork: ({ checkpoint }) =>
				canFork($.props, checkpoint) ? $.evolve({ confirming: null }).emit(CheckpointsEvents.RequestedFork({ id: $.props.id, checkpoint })) : $.model,
		}),
})
