import { Effect, Schema, Stream } from "effect"
import { Mount } from "effect/ui"
import { Html } from "effect/ui/html"
import { UiSchema } from "effect/ui"
import { afterEach, describe, expect, it } from "vitest"
import { commands } from "vitest/browser"
import { dragSort, dragSortAttrs } from "../../src/DragSort.ts"
import { mount, until } from "./harness.ts"

// A drag held at a scroller's edge scrolls it. A virtual list draws the rows it scrolled to only
// once it hears the scroll, sometimes a frame later: the drag looks for a drop target in the frame
// the user sees, before scrolling again, and over rows not drawn yet the last row holds. A release
// lands on a row, never on nothing.

let dispose = async () => {}
afterEach(() => dispose())

const ROW = 28
const COUNT = 400

/**
 * Draws exactly the rows in view, cut at the scroller's bottom edge: each time it scrolls, or, `late`,
 * only the first screen (a list that falls behind)
 */
const rowsOf = (late: boolean) => Mount.makeStream(`DragSortScrollTest.Rows${late ? "Late" : ""}`, {}, (scroller: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const list = scroller.firstElementChild as HTMLElement
				const draw = () => {
					const top = scroller.scrollTop
					const first = Math.floor(top / ROW)
					const window = document.createElement("div")
					window.style.cssText = `position: absolute; left: 0; right: 0; top: ${first * ROW}px; height: ${top + scroller.clientHeight - first * ROW}px; overflow: hidden`
					for (let i = first; i < COUNT && i * ROW < top + scroller.clientHeight; i++) {
						const row = document.createElement("div")
						row.textContent = `Row ${i}`
						row.style.height = `${ROW}px`
						for (const [name, value] of Object.entries({ ...dragSortAttrs.into(`r${i}`), ...(i === 1 ? dragSortAttrs.item("r1") : {}) })) {
							if (value !== undefined) row.setAttribute(name, value)
						}
						window.append(row)
					}
					list.replaceChildren(window)
				}
				draw()
				if (late) return () => {}
				scroller.addEventListener("scroll", draw)
				return () => scroller.removeEventListener("scroll", draw)
			}),
			(stop) => Effect.sync(stop),
		),
	),
)

const Rows = { now: rowsOf(false), late: rowsOf(true) }

const Message = UiSchema.TaggedEnum({ Dropped: { into: Schema.String }, Cancelled: {} })
const Sortable = Html.component({ name: "DragSortScroll", props: Schema.Struct({ late: Schema.Boolean }), model: Schema.Struct({ dropped: Schema.String }), message: Message }).make({
	init: () => ({ dropped: "" }),
	update: { Dropped: (_, { into }) => ({ dropped: into }), Cancelled: () => ({ dropped: "cancelled" }) },
	view: (h, model) =>
		h.div
			.attrs({ "data-dropped": model.dropped })
			.onMount(dragSort("DragSortScrollTest.Drag", (event) => (event.phase === "dropOn" ? Message.Dropped({ into: event.into }) : event.phase === "cancel" ? Message.Cancelled() : undefined))({}))
			.children(
				h.div
					.attrs({ "data-scroller": "", style: "height: 280px; width: 240px; overflow-y: auto" })
					.onMount((h.props.late ? Rows.late : Rows.now)({}))
					.children(h.div.attrs({ style: `position: relative; height: ${COUNT * ROW}px` })),
			),
})

const dragToEdge = async (late: boolean) => {
	const mounted = mount(Sortable, { late }, { width: 400, height: 400 })
	dispose = mounted.dispose
	const root = mounted.root
	await until(() => root.querySelector("[data-drag-item='r1']") !== null, "the rows are drawn")
	const scroller = root.querySelector<HTMLElement>("[data-scroller]")!
	const from = root.querySelector("[data-drag-item='r1']")!.getBoundingClientRect()
	await commands.dragBy("[data-drag-item='r1']", 0, scroller.getBoundingClientRect().bottom - 8 - (from.top + from.height / 2), 600)
	const holder = root.querySelector<HTMLElement>("[data-dropped]")!
	await until(() => holder.getAttribute("data-dropped") !== "", "the drag ends")
	expect(scroller.scrollTop).toBeGreaterThan(0)
	return { dropped: holder.getAttribute("data-dropped")!, top: scroller.scrollTop }
}

describe("a drag held at a list's edge", () => {
	it("drops on a row in view, the list drawing rows as it hears the scroll", async () => {
		const { dropped, top } = await dragToEdge(false)
		expect(dropped).toMatch(/^r\d+$/)
		const at = Number(dropped.slice(1))
		expect(at * ROW).toBeGreaterThanOrEqual(top - ROW)
		expect(at * ROW).toBeLessThan(top + 280)
	})

	it("drops on the last row shown under the pointer, the list falling behind the scroll", async () => {
		// the pointer stops 8px above the bottom edge, over row 9 of the first screen
		expect((await dragToEdge(true)).dropped).toBe("r9")
	})
})
