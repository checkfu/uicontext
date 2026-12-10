import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { AppFrame, movedIds, noLift } from "../../src/native/AppFrame.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { role, run } from "./native.ts"

// The drawer's own order on a phone: a long press lifts a favorite, a drag carries it, and letting
// go drops it without opening it. Screen readers move it up or down.

const tap = { x: 0, y: 0 }
const gesture = (dy: number) => ({ x0: 0, y0: 0, moveX: 0, moveY: dy, dx: 0, dy, vx: 0, vy: 0, numberActiveTouches: 1 })

const Lift = Schema.Struct({ item: Schema.NullOr(Schema.String), dy: Schema.Number })
const Move = Schema.NullOr(Schema.Struct({ section: Schema.String, item: Schema.String, before: Schema.NullOr(Schema.String) }))
const Message = UiSchema.TaggedEnum({ Changed: { lift: Lift, move: Move }, Opened: { href: Schema.String }, ChangedDrawer: { open: Schema.Boolean } })

const App = Native.component({
	name: "ReorderApp",
	props: Schema.Struct({}),
	model: Schema.Struct({ order: Schema.Array(Schema.String), lift: Lift, opened: Schema.Array(Schema.String) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ order: ["roadmap", "bugs", "mine"], lift: noLift, opened: [] }),
	update: {
		Changed: ($, { lift, move }) => $.evolve({ lift: () => lift, order: (order) => (move === null ? order : movedIds(order, move.item, move.before)) }),
		Opened: ($, { href }) => $.evolve({ opened: (o) => [...o, href] }),
		ChangedDrawer: ($) => $.model,
	},
	view: (h, model) =>
		AppFrame(h, {
			app: { name: "Northstar", mark: "N", href: "/" },
			sections: [{ id: "favorites", label: "Favorites", reorderable: true, items: model.order.map((id) => ({ id, label: id, href: `/v/${id}` })) }],
			current: undefined,
			title: "Home",
			drawer: { open: true, onOpenChange: (open) => Message.ChangedDrawer({ open }) },
			navigate: (href) => Message.Opened({ href }),
			reorder: { lift: model.lift, onChange: (lift, move) => Message.Changed({ lift, move }) },
			main: h.text.children(`order ${model.order.join(" ")} · opened ${model.opened.length}`),
		}),
})

describe("native drawer reorder", () => {
	it("lifts a link with a long press, carries it down two rows and drops it there, without opening it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(App, {})
				yield* play.fire(Locator.testId("frame-link-roadmap"), "longPress", tap)
				yield* play.fire(Locator.testId("frame-link-roadmap"), "pan", gesture(70))
				yield* play.fire(Locator.testId("frame-link-roadmap"), "panEnd", gesture(70))
				yield* play.expect(Locator.text("order bugs mine roadmap · opened 0")).toExist()
			}),
		))

	it("puts a link back when it's let go near where it was", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(App, {})
				yield* play.fire(Locator.testId("frame-link-bugs"), "longPress", tap)
				yield* play.fire(Locator.testId("frame-link-bugs"), "panEnd", gesture(8))
				yield* play.expect(Locator.text("order roadmap bugs mine · opened 0")).toExist()
			}),
		))

	it("offers Move up and Move down to screen readers, and a tap still opens the link", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(App, {})
				const actions = (id: string) => ((play.root.get(Locator.testId(`frame-link-${id}`)).props?.["accessibilityActions"] ?? []) as ReadonlyArray<{ readonly name: string }>).map((a) => a.name)
				expect(actions("roadmap")).toEqual(["moveDown"])
				expect(actions("bugs")).toEqual(["moveUp", "moveDown"])
				yield* play.fire(Locator.testId("frame-link-mine"), "accessibilityAction", { actionName: "moveUp" })
				yield* play.expect(Locator.text("order roadmap mine bugs · opened 0")).toExist()
				yield* play.fire(role("link", { name: "roadmap" }), "press", tap)
				yield* play.expect(Locator.text("order roadmap mine bugs · opened 1")).toExist()
			}),
		))
})
