import { Command, Component, UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { Clipboard } from "./Clipboard.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// A record header's copy actions, with no view: a row of quiet icon buttons that copy the record's
// link, key or branch name, each with a shortcut on the web. The browser draws it in
// ./CopyActions.ts and a phone in ./native/CopyActions.ts. It writes to `Clipboard` (./Clipboard.ts)
// and emits `Copied` so the app can toast.

export { clipboardLayer } from "./Clipboard.ts"

/** The marks a copy action can wear; the two sheets by default. */
export const CopyActionIcon = /* @__PURE__ */ Schema.Literals(["copy", "link", "branch", "tag", "key", "mail", "doc", "terminal"])
export type CopyActionIcon = typeof CopyActionIcon.Type

export const CopyActionKeys = /* @__PURE__ */ Schema.Struct({
	/** the key as the browser names it: ",", ".", "c" */
	key: Schema.String,
	/** Cmd on a Mac, Ctrl elsewhere */
	mod: Schema.optionalKey(Schema.Boolean),
	shift: Schema.optionalKey(Schema.Boolean),
})
export type CopyActionKeys = typeof CopyActionKeys.Type

export const CopyAction = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what the button does, read out and shown on hover: "Copy link" */
	label: Schema.String,
	/** the text that goes on the clipboard */
	value: Schema.String,
	icon: Schema.optionalKey(CopyActionIcon),
	/** a shortcut on the web, such as Mod+Shift+, */
	keys: Schema.optionalKey(CopyActionKeys),
})
export type CopyAction = typeof CopyAction.Type

export const CopyActionsProps = /* @__PURE__ */ Schema.Struct({
	/** names the group: "Copy" */
	label: Schema.String,
	items: Schema.Array(CopyAction),
	/** "ghost" by default, for a header; "outline" for buttons that stand alone */
	emphasis: Schema.optionalKey(Schema.Literals(["ghost", "outline"])),
})
export type CopyActionsProps = typeof CopyActionsProps.Type

export const CopyActionsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PressedCopy: { id: Schema.String },
	CompletedCopy: { attempt: Schema.Number, id: Schema.String, value: Schema.String, copied: Schema.Boolean },
	CompletedFeedbackDelay: { attempt: Schema.Number },
})

export const CopyActionsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** `value` went on the clipboard from the action `id`: a place to toast */
	Copied: { id: Schema.String, value: Schema.String },
	/** the clipboard refused `value`: toast it with the value to select, as a result never shows inline */
	CopyFailed: { id: Schema.String, value: Schema.String },
})

/** Writes one action's value to the `Clipboard` below and says whether it took. */
export const WriteCopyAction = /* @__PURE__ */ Command.make(
	"uicontext/WriteCopyAction",
	{ args: { id: Schema.String, value: Schema.String, attempt: Schema.Number }, mode: "switch" },
	({ id, value, attempt }) =>
		Effect.gen(function* () {
			const clipboard = yield* Clipboard
			return yield* clipboard.write(value)
		}).pipe(Effect.match({
			onSuccess: () => CopyActionsMessage.CompletedCopy({ attempt, id, value, copied: true }),
			onFailure: () => CopyActionsMessage.CompletedCopy({ attempt, id, value, copied: false }),
		})),
)

/** Waits out the moment the check shows. */
export const WaitForCopyActionsFeedback = /* @__PURE__ */ Command.make(
	"uicontext/WaitForCopyActionsFeedback",
	{ args: { attempt: Schema.Number }, mode: "switch" },
	({ attempt }) => Effect.sleep(1600).pipe(Effect.as(CopyActionsMessage.CompletedFeedbackDelay({ attempt }))),
)

/** "mod+shift+," for Kbd and a tooltip. */
export const keysText = (keys: CopyActionKeys) => [keys.mod === true && "mod", keys.shift === true && "shift", keys.key].filter((part) => part !== false).join("+")

const CopyActionsDefinition = /* @__PURE__ */ Component.define({
	name: "CopyActions",
	props: CopyActionsProps,
	model: Schema.Struct({ attempt: Schema.Number, copied: Schema.NullOr(Schema.String), failed: Schema.NullOr(Schema.String) }),
	message: CopyActionsMessage,
	events: CopyActionsEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: false,
})

/**
 * Copies an action's value on a press, shows a check for a moment, or says it couldn't. Only the
 * latest press counts. Hosts finish it with `Html.component(CopyActionsLogic)` or
 * `Native.component(CopyActionsLogic)`.
 */
export const CopyActionsLogic = /* @__PURE__ */ CopyActionsDefinition.logic({
	init: () => ({ attempt: 0, copied: null, failed: null }),
	update: ($, message) =>
		CopyActionsMessage.match(message, {
			PressedCopy: ({ id }) => {
				const item = $.props.items.find((i) => i.id === id)
				if (item === undefined) return $.model
				const attempt = $.model.attempt + 1
				return $.evolve({ attempt, copied: null, failed: null }).run(WriteCopyAction.make({ id, value: item.value, attempt }))
			},
			CompletedCopy: ({ attempt, id, value, copied }) =>
				attempt !== $.model.attempt ? $.model
					: copied ? $.evolve({ copied: id }).run(WaitForCopyActionsFeedback.make({ attempt })).emit(CopyActionsEvents.Copied({ id, value }))
						: $.evolve({ failed: id }).emit(CopyActionsEvents.CopyFailed({ id, value })),
			CompletedFeedbackDelay: ({ attempt }) => attempt === $.model.attempt ? $.evolve({ copied: null }) : $.model,
		}),
})
