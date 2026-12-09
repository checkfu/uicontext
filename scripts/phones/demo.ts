import * as Native from "@effect/ui-native/Native"
import { UiSchema, Route } from "effect/ui"
import { Locator, type Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import type { MenuEntry } from "../../src/Menu.core.ts"
import type { Actor } from "../../src/domain/Actor.ts"
import type { Item, Property } from "../../src/domain/Record.ts"
import { type Theme, themed, themeOf, ThemeProvider, themeSource } from "../../src/native/Theme.ts"
import type { Shape as CanvasShape } from "../../src/canvas/Scene.ts"

// What each piece's Phone preview shows: a small screen that draws it, as the browser's preview does.
// Each piece's demo is its own module, ./demos/<slug>.ts, so a docs page loads only its own; this one
// holds what they share and imports no piece. scripts/phones.ts draws them all at build time on
// TestHost; the docs' Native tab runs one live (www/src/phone/live.ts). A screen keeps what the
// reader changes (`state`), so a switch switches.

export const Message = UiSchema.TaggedEnum({ Noop: {}, Set: { key: Schema.String, value: Schema.Unknown }, Put: { values: Schema.Record(Schema.String, Schema.Unknown) } })
export type Message = typeof Message.Type

export const noop = Message.Noop()
export const none = () => noop

// a kept value's type: "home" keeps any string, true any boolean
type Widen<A> = A extends string ? string : A extends number ? number : A extends boolean ? boolean : A

/** What a demo screen keeps: a value per key, `initial` until the reader changes it. */
export interface State {
	readonly get: <A>(key: string, initial: A) => Widen<A>
	/** the message that keeps `value` under `key` */
	readonly set: (key: string) => (value: unknown) => Message
	/** the message that keeps a fixed `value` under `key` */
	readonly to: (key: string, value: unknown) => Message
	/** the message that keeps several values at once */
	readonly put: (values: Readonly<Record<string, unknown>>) => Message
}

const stateOf = (values: Readonly<Record<string, unknown>>): State => ({
	get: <A,>(key: string, initial: A) => (key in values ? values[key] : initial) as Widen<A>,
	set: (key) => (value) => Message.Set({ key, value }),
	to: (key, value) => Message.Set({ key, value }),
	put: (values) => Message.Put({ values }),
})

// a demo may draw pieces that need what the app gives them (a router, the toast provider)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Draw = (h: Native.H<Message>, state: State) => Native.NoTextInput<Message, any>

export interface Demo {
	readonly view: Draw
	/** presses the screen into the state shown, such as a menu open */
	readonly act?: (play: Pick<Play.Play<unknown, Message, never, never>, "fire">) => Effect.Effect<void, unknown>
}

export const styles = themed((t: Theme) => ({
	body: { gap: t.space.xl, padding: t.space.xl },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.md },
	line: { ...t.type.body, color: t.color.fg, paddingVertical: t.space.md, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	status: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl, paddingVertical: t.space.xs },
} as const))

/** A screen of stacked rows, padded like an app's. */
export const screen = (...rows: ReadonlyArray<Draw>): Demo => ({ view: (h, state) => h.view.style(styles(themeOf(h)).body).children(...rows.map((row) => row(h, state))) })

export const row = (...items: ReadonlyArray<Draw>): Draw => (h, state) => h.view.style(styles(themeOf(h)).row).children(...items.map((item) => item(h, state)))

/** A stateful piece, optionally pressed into a state first. */
export const scene = (view: Draw, act?: Demo["act"]): Demo => (act === undefined ? { view } : { view, act })

/** The same, padded like a screen's content. */
export const padded = (view: Draw, act?: Demo["act"]): Demo => scene((h, state) => h.view.style(styles(themeOf(h)).body).children(view(h, state)), act)

export const press = (name: string): Demo["act"] => (play) =>
	play.fire(Locator.make(name, (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "button" && n.props?.["accessibilityLabel"] === name)), "press", { x: 0, y: 0 })

// ---- sample data ----------------------------------------------------------------------------------

export const entries: ReadonlyArray<MenuEntry> = [
	{ _tag: "Item", value: "rename", label: "Rename", description: "Give it a new name" },
	{ _tag: "Item", value: "duplicate", label: "Duplicate" },
	{ _tag: "Checkbox", value: "pinned", label: "Pinned", checked: true },
	{ _tag: "Separator" },
	{ _tag: "Submenu", value: "move", label: "Move to", entries: [{ _tag: "Item", value: "archive", label: "Archive" }] },
	{ _tag: "Item", value: "delete", label: "Delete", tone: "danger" },
]

export const canvasShapes: ReadonlyArray<CanvasShape> = [
	{ id: "home", kind: "frame", name: "Home", parent: null, x: 0, y: 0, w: 342, h: 560, fills: [{ id: "f", color: "#FFFFFF" }], clip: true },
	{ id: "title", kind: "text", name: "Title", parent: "home", x: 24, y: 40, w: 294, h: 34, text: "Good morning", fills: [{ id: "t", color: "#18181B" }], font: { family: "Inter", size: 26, weight: 700, lineHeight: 1.3, letterSpacing: 0, align: "left" } },
	{ id: "card", kind: "rect", name: "Card", parent: "home", x: 24, y: 96, w: 294, h: 140, radius: 16, fills: [{ id: "c", color: "#5B5BD6" }] },
	{ id: "dot", kind: "ellipse", name: "Avatar", parent: "home", x: 24, y: 256, w: 56, h: 56, fills: [{ id: "d", color: "#F5A524" }] },
]

/** The routes links in the demos go to; scripts/phones.ts serves them, as an app's router would. */
export const PhoneRoute = Route.union({ Home: Route.make("/"), Issues: Route.make("/issues"), You: Route.make("/you"), Settings: Route.make("/settings") })

export const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
export const alan: Actor = { id: "alan", name: "Alan Turing", kind: "person" }
export const scout: Actor = { id: "scout", name: "Scout", kind: "agent" }

export const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "done", label: "Done" }] },
	{ key: "labels", label: "Labels", kind: "multiSelect", options: [{ value: "bug", label: "Bug" }, { value: "ui", label: "UI" }] },
	{ key: "points", label: "Points", kind: "number" },
	{ key: "urgent", label: "Urgent", kind: "checkbox" },
]

export const issues: ReadonlyArray<Item> = [
	{ id: "i1", prefix: "ENG-1", title: "Crash on save", values: { status: "todo", labels: ["bug"], points: 3 } },
	{ id: "i2", prefix: "ENG-2", title: "Dark mode", values: { status: "done", labels: [], points: 1 } },
	{ id: "i3", prefix: "ENG-3", title: "Slow search", values: { status: "todo", labels: ["ui"], points: 5 } },
]

export const tabItems = [
	{ id: "home", label: "Home", icon: "chat" },
	{ id: "activity", label: "Activity", icon: "bell", count: 3, noun: "mention" },
	{ id: "you", label: "You", icon: "person", dot: true },
] as const

export const rows = (h: Native.H<Message>, ...titles: ReadonlyArray<string>) => titles.map((title) => h.text.style(styles(themeOf(h)).line).children(title))

export const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"]
export const revenue = [42, 46, 45, 51, 58, 61, 66, 72]
export const costs = [30, 31, 35, 34, 36, 38, 37, 40]

export const usd = { style: "currency", currency: "USD", digits: 0 } as const

export const seriesOf = (id: string, label: string, values: ReadonlyArray<number>, extra: { readonly line?: "dashed"; readonly mark?: "line"; readonly axis?: "end" } = {}) => ({
	id, label, points: months.map((x, i) => ({ x, y: (values[i] ?? 0) * 1000 })), ...extra,
})

// ---- the phone ------------------------------------------------------------------------------------

/** The phone `demo` runs on: its screen in a theme, light, dark or the device's. */
export const phoneOf = (demo: Demo) => {
	const Screen = Native.component({
		name: "PhoneScreen",
		model: Schema.Struct({ values: Schema.Record(Schema.String, Schema.Unknown) }),
		message: Message,
		reads: { theme: themeSource },
	}).make({
		init: () => ({ values: {} }),
		update: {
			Noop: ($) => $.model,
			Set: ($, { key, value }) => $.evolve({ values: { ...$.model.values, [key]: value } }),
			Put: ($, { values }) => $.evolve({ values: { ...$.model.values, ...values } }),
		},
		view: (h, { values }) => h.view.style({ flex: 1 }).children(demo.view(h, stateOf(values))),
	})
	return Native.component({
		name: "Phone",
		props: Schema.Struct({ name: Schema.String, scheme: Schema.Literals(["light", "dark", "system"]) }),
		model: Schema.Struct({}),
		message: Message,
	}).make({
		init: () => ({}),
		update: { Noop: ($) => $.model, Set: ($) => $.model, Put: ($) => $.model },
		view: (h) => ThemeProvider(h, { props: { name: h.props.name, scheme: h.props.scheme }, view: () => Screen(h, {}) }),
	})
}
