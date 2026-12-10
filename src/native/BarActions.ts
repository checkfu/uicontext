import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema, type View } from "effect/ui"
import { Schema } from "effect"
import { pressFeedback } from "./Theme.ts"

// A screen's buttons in the app's bar, such as Done while a page is edited. AppFrame draws the bar,
// over every screen of the stack, so a screen can't place them itself: it reports them instead, and
// the frame draws the top screen's at the bar's end, in place of the app's own `actions`. A press
// comes back to the screen that reported it, as a message.
//
// The frame and `stackPanes` set this up. A screen reads `ScreenActions`, reporting its actions from
// its Model and turning a press into a message:
//
//   reads: {
//     bar: {
//       provider: ScreenActions,
//       optional: true,
//       report: (model) => (model.editing ? [{ id: "done", label: "Done", tone: "primary" }] : []),
//       onChange: ({ pressed }) => (pressed?.action === "done" ? Msg.PressedDone() : undefined),
//     },
//   },
//
// A screen whose buttons hang on more than its Model, such as a draft against a saved record from a
// query, reports them from its view instead, with BarButtons around what it draws:
//
//   BarButtons(h, {
//     props: { actions: [{ id: "save", label: "Save", tone: "primary", disabled: !dirty }] },
//     onEmit: { Pressed: ({ action }) => (action === "save" ? Msg.PressedSave() : undefined) },
//     view: () => content,
//   })
//
// An app that draws its stack without `stackPanes` wraps each screen once, under the frame:
//
//   Stack(h, { entries, screen: (s, entry) => screenActions(s, { entry, top: entry.id === entries.at(-1)?.id, view: () => screen(s, entry) }) })

/** A button a screen puts in the bar: its label, and `primary` for the one that ends a task, such as Done. */
export const BarAction = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	tone: Schema.optional(Schema.Literals(["primary", "danger"])),
	disabled: Schema.optional(Schema.Boolean),
})
export type BarAction = typeof BarAction.Type

/** What a screen in the stack tells the frame: its entry, whether it's on top, which pane, and its actions. */
const ScreenReport = Schema.Struct({
	entry: Schema.String,
	top: Schema.Boolean,
	pane: Schema.Literals(["main", "detail"]),
	actions: Schema.Array(BarAction),
})
type ScreenReport = typeof ScreenReport.Type

/** The last press: on which screen, which action, and a count so the same action pressed twice is two presses. */
const Pressed = Schema.NullOr(Schema.Struct({ entry: Schema.String, action: Schema.String, n: Schema.Number }))

const BarMessage = UiSchema.TaggedEnum({
	PressedAction: { entry: Schema.String, action: Schema.String },
})

/** The frame's end of it: collects each screen's actions and keeps the last press. AppFrame hosts it. */
export const BarActions = Native.component({
	name: "BarActions",
	props: Schema.Struct({}),
	model: Schema.Struct({ pressed: Pressed }),
	message: BarMessage,
	shares: {
		value: ({ model }) => ({ pressed: model.pressed }),
		schema: Schema.Struct({ pressed: Pressed }),
		collects: { schema: ScreenReport },
	},
	// a press is an event, not a place to come back to
	restore: false,
}).make({
	init: () => ({ pressed: null }),
	update: {
		PressedAction: ($, { entry, action }) => $.set({ pressed: { entry, action, n: ($.model.pressed?.n ?? 0) + 1 } }),
	},
	parts: (p) => {
		const top = (pane: "main" | "detail") => p.collected.find((report) => report.top && report.pane === pane)
		return {
			/** the top screen's actions, in the page's bar; undefined while it reports none */
			main: shown(top("main")),
			/** the actions of the screen beside the list, where the window splits */
			detail: shown(top("detail")),
			/** makes an element press the action */
			press: p.part("view", (b, action: ShownAction, pressedStyle?: Native.ViewStyle) =>
				Pressable({ view: b }, {
					element: b,
					...(action.disabled === true ? {} : { onPress: BarMessage.PressedAction({ entry: action.entry, action: action.id }) }),
					props: { ...pressFeedback(pressedStyle), hitSlop: 4 },
				})),
		}
	},
})

/** An action as the frame draws it, with the screen it goes back to. */
export interface ShownAction extends BarAction {
	readonly entry: string
}

const shown = (report: ScreenReport | undefined): ReadonlyArray<ShownAction> | undefined =>
	report === undefined || report.actions.length === 0 ? undefined : report.actions.map((action) => ({ ...action, entry: report.entry }))

const ScreenMessage = UiSchema.TaggedEnum({
	Collected: { actions: Schema.Array(BarAction) },
})

/**
 * One screen of the stack: what its parts report reaches the frame with the screen's entry, and a
 * press on one comes back as `pressed`. Read it from the screen, as above.
 */
export const ScreenActions = Native.component({
	name: "ScreenActions",
	props: Schema.Struct({ entry: Schema.String, top: Schema.Boolean, pane: Schema.Literals(["main", "detail"]) }),
	model: Schema.Struct({ actions: Schema.Array(BarAction) }),
	message: ScreenMessage,
	shares: {
		// only this screen's presses
		value: ({ props, reads }) => {
			const pressed = reads.frame?.pressed
			return { pressed: pressed === null || pressed === undefined || pressed.entry !== props.entry ? null : { action: pressed.action, n: pressed.n } }
		},
		schema: Schema.Struct({ pressed: Schema.NullOr(Schema.Struct({ action: Schema.String, n: Schema.Number })) }),
		collects: { schema: Schema.Array(BarAction), onChange: (reports) => ScreenMessage.Collected({ actions: reports.flat() }) },
	},
	reads: {
		frame: {
			provider: BarActions,
			optional: true,
			report: (model, props) => ({ entry: props.entry, top: props.top, pane: props.pane, actions: model.actions }),
		},
	},
	restore: false,
}).make({
	init: () => ({ actions: [] }),
	update: {
		Collected: ($, { actions }) => $.set({ actions }),
	},
	parts: () => ({}),
})

/** Wraps a stack entry's screen, so what it reports reaches the frame: `top` on the screen on top. */
export const screenActions = <R>(s: Native.H<never>, options: {
	readonly entry: { readonly id: number }
	readonly top: boolean
	readonly pane?: "main" | "detail" | undefined
	readonly view: () => Native.NoTextInput<never, R>
}): Native.NoTextInput<never, R> =>
	ScreenActions(s, {
		key: "bar",
		props: { entry: String(options.entry.id), top: options.top, pane: options.pane ?? "main" },
		view: () => options.view() as View.Content<never, R>,
	}) as unknown as Native.NoTextInput<never, R>

const BarButtonsMessage = UiSchema.TaggedEnum({
	Heard: { action: Schema.String },
})

/** A press on one of the buttons BarButtons reported. */
export const BarButtonsEvents = UiSchema.TaggedEnum({
	Pressed: { action: Schema.String },
})

/**
 * A screen's bar buttons from anything its view knows: a query's result, a read, a draft. It reports
 * `actions` to the screen around it, as a screen's own `report` does from its Model, and emits a
 * press on one of them, so several can sit in one screen. Outside a stack's screen it reports to nobody.
 */
export const BarButtons = Native.component({
	name: "BarButtons",
	props: Schema.Struct({ actions: Schema.Array(BarAction) }),
	model: Schema.Null,
	message: BarButtonsMessage,
	events: BarButtonsEvents,
	reads: {
		bar: {
			provider: ScreenActions,
			optional: true,
			report: (_model, props) => props.actions,
			onChange: ({ pressed }) => (pressed === null ? undefined : BarButtonsMessage.Heard({ action: pressed.action })),
		},
	},
	restore: false,
}).make({
	init: () => null,
	update: {
		// only this one's buttons, and only while they can be pressed
		Heard: ($, { action }) => ($.props.actions.some((a) => a.id === action && a.disabled !== true) ? $.emit(BarButtonsEvents.Pressed({ action })) : $.model),
	},
	parts: () => ({}),
})
