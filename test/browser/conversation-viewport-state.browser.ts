import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { ConversationViewport } from "../../src/ConversationViewport.ts"
import { only } from "../../src/Emit.ts"
import { frames, mount, until } from "./harness.ts"

// What only a laid-out view shows: where it opens, what it says about following, and when it asks
// for the rows beyond the ones drawn.

/** Rows 40px tall each, so no font decides where things land. */
const rows = <M>(h: Html.H<M>, from: number, to: number) =>
	Array.from({ length: to - from }, (_, i) =>
		h.div.key(`m${from + i}`).attrs({ id: `m${from + i}`, "data-anchor": "", style: "margin: 0; height: 40px" }).children(`Message ${from + i}`),
	)

const region = (name: string) => page.getByRole("region", { name }).element() as HTMLElement
/** What the page's status line says. */
const said = () => page.getByRole("status").element().textContent
const click = (name: string) => page.getByRole("button", { name }).click()

const LinkedMessage = UiSchema.TaggedEnum({ ClickedOpen: { row: Schema.Number }, ClickedLoaded: {} })

const Linked = Html.component({
	name: "ConversationViewportLinked",
	model: Schema.Struct({ at: Schema.Number, loaded: Schema.Number }),
	message: LinkedMessage,
}).make({
	init: () => ({ at: 20, loaded: 60 }),
	update: {
		ClickedOpen: ($, { row }) => $.evolve({ at: row }),
		ClickedLoaded: ($) => $.evolve({ loaded: (n) => n + 40 }),
	},
	view: (h, model) => h.div.children(
		ConversationViewport(h, {
			key: "viewport",
			props: { label: "Linked history", maxHeight: 240, openAt: `m${model.at}` },
			onEmit: only({}),
			slots: { content: h.div.children(...rows(h, 0, model.loaded)) },
		}),
		h.button.attr("type", "button").on("click", LinkedMessage.ClickedOpen({ row: 40 })).children("Open at 40"),
		h.button.attr("type", "button").on("click", LinkedMessage.ClickedOpen({ row: 80 })).children("Open at 80"),
		h.button.attr("type", "button").on("click", LinkedMessage.ClickedOpen({ row: 98 })).children("Open at 98"),
		h.button.attr("type", "button").on("click", LinkedMessage.ClickedLoaded()).children("Load more"),
	),
})

it("opens at a named row about a third of the way down, and again when the row changes", async () => {
	const { dispose } = mount(Linked, {})
	try {
		await expect.element(page.getByRole("region", { name: "Linked history" })).toBeVisible()
		const viewport = region("Linked history")
		const jump = page.getByRole("button", { name: "Jump to latest" })
		// the row's top, less a third of the 240px view
		const opensAt = (row: number) => row * 40 - 80
		await until(() => viewport.scrollTop === opensAt(20), "opens on the linked row")
		await expect.element(jump).toBeVisible()

		// the reader has moved on since: a row named anew is gone to
		viewport.scrollTop = 0
		await frames(2)
		await click("Open at 40")
		await until(() => viewport.scrollTop === opensAt(40), "opens on the row named later")

		// a row not loaded yet moves nothing, and opens the view once it is here
		await click("Open at 80")
		await frames(4)
		expect(viewport.scrollTop).toBe(opensAt(40))
		await click("Load more")
		await until(() => viewport.scrollTop === opensAt(80), "opens on the row once it has loaded")

		// less than a screen follows the row: the bottom shows it, and the view follows
		await click("Open at 98")
		await until(() => viewport.scrollTop === 4000 - 240, "the bottom shows the row")
		await expect.element(jump).not.toBeInTheDocument()
	} finally {
		await dispose()
	}
})

const SaidMessage = UiSchema.TaggedEnum({ SaidFollowing: { following: Schema.Boolean } })

const SaysFollowing = Html.component({
	name: "ConversationViewportSaysFollowing",
	props: Schema.Struct({ later: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({ said: Schema.Array(Schema.Boolean) }),
	message: SaidMessage,
}).make({
	init: () => ({ said: [] }),
	update: { SaidFollowing: ($, { following }) => $.evolve({ said: (said) => [...said, following] }) },
	view: (h, model) => h.div.children(
		h.output.children(model.said.join(",")),
		ConversationViewport(h, {
			key: "viewport",
			props: { label: "Said history", maxHeight: 240, ...(h.props.later === undefined ? {} : { later: h.props.later }) },
			onEmit: only({ Following: ({ following }) => SaidMessage.SaidFollowing({ following }) }),
			slots: { content: h.div.children(...rows(h, 0, 60)) },
		}),
	),
})

it("says once that it follows as the view opens, then each time that changes", async () => {
	const { dispose } = mount(SaysFollowing, {})
	try {
		await expect.element(page.getByRole("region", { name: "Said history" })).toBeVisible()
		const viewport = region("Said history")
		await until(() => said() === "true", "says it follows as it opens")
		viewport.scrollTop = 100
		await until(() => said() === "true,false", "says the reader scrolled back")
		viewport.scrollTop = viewport.scrollHeight
		await until(() => said() === "true,false,true", "says the reader is back at the newest")
	} finally {
		await dispose()
	}
})

it("says it follows nothing as a window opens with newer rows waiting below", async () => {
	const { dispose } = mount(SaysFollowing, { later: true })
	try {
		await expect.element(page.getByRole("region", { name: "Said history" })).toBeVisible()
		await until(() => said() === "false", "says it follows nothing")
	} finally {
		await dispose()
	}
})

it("cancels a letter typed into the region, so no page key runs on it, and lets the scrolling keys through", async () => {
	const { dispose } = mount(SaysFollowing, {})
	// what the page hears of each key: whether the region had cancelled it by the time it arrived
	const heard: Array<{ readonly key: string; readonly prevented: boolean }> = []
	const probe = (event: KeyboardEvent) => heard.push({ key: event.key, prevented: event.defaultPrevented })
	document.addEventListener("keydown", probe)
	try {
		await expect.element(page.getByRole("region", { name: "Said history" })).toBeVisible()
		region("Said history").focus({ preventScroll: true })
		await userEvent.keyboard("c")
		await userEvent.keyboard("{ArrowUp}")
		expect(heard).toEqual([{ key: "c", prevented: true }, { key: "ArrowUp", prevented: false }])
	} finally {
		document.removeEventListener("keydown", probe)
		await dispose()
	}
})

const WindowMessage = UiSchema.TaggedEnum({
	ReachedStart: {},
	ReachedEnd: {},
	ClickedOlder: {},
	ClickedNewer: {},
	ClickedLetGo: {},
})

// a window of a long conversation, as an app draws it around a linked message. The app counts each
// time the view reaches an end, and draws, or lets go of, the rows beyond the window by hand.
const Window = Html.component({
	name: "ConversationViewportWindow",
	props: Schema.Struct({ from: Schema.Number, to: Schema.Number, later: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({ from: Schema.Number, to: Schema.Number, starts: Schema.Number, ends: Schema.Number }),
	message: WindowMessage,
}).make({
	init: ({ props }) => ({ from: props.from, to: props.to, starts: 0, ends: 0 }),
	update: {
		ReachedStart: ($) => $.evolve({ starts: (n) => n + 1 }),
		ReachedEnd: ($) => $.evolve({ ends: (n) => n + 1 }),
		ClickedOlder: ($) => $.evolve({ from: (n) => Math.max(0, n - 20) }),
		ClickedNewer: ($) => $.evolve({ to: (n) => n + 20 }),
		ClickedLetGo: ($) => $.evolve({ from: $.props.from, to: $.props.to }),
	},
	view: (h, model) => h.div.children(
		// what the view has told: times at the top, times at the end
		h.output.children(`${model.starts}/${model.ends}`),
		ConversationViewport(h, {
			key: "viewport",
			props: { label: "Window", maxHeight: 240, ...(h.props.later === undefined ? {} : { later: h.props.later }) },
			onEmit: only({ ReachedStart: () => WindowMessage.ReachedStart(), ReachedEnd: () => WindowMessage.ReachedEnd() }),
			slots: { content: h.div.children(...rows(h, model.from, model.to)) },
		}),
		h.button.attr("type", "button").on("click", WindowMessage.ClickedOlder()).children("Older"),
		h.button.attr("type", "button").on("click", WindowMessage.ClickedNewer()).children("Newer"),
		h.button.attr("type", "button").on("click", WindowMessage.ClickedLetGo()).children("Let go"),
	),
})

it("tells the top again once the older rows it drew are let go", async () => {
	const { dispose } = mount(Window, { from: 40, to: 60 })
	try {
		await expect.element(page.getByRole("region", { name: "Window" })).toBeVisible()
		const viewport = region("Window")
		const drawn = () => viewport.querySelectorAll("[data-anchor]").length
		await until(() => viewport.scrollTop === 560, "opens at the newest of its 20 rows")
		viewport.scrollTop = 0
		await until(() => said() === "1/0", "the top is told")
		await click("Older")
		await until(() => drawn() === 40, "older rows draw above")
		viewport.scrollTop = viewport.scrollHeight
		await until(() => viewport.scrollTop === 1360, "back at the newest")
		await click("Let go")
		await until(() => drawn() === 20, "the older rows are let go")
		viewport.scrollTop = 0
		await until(() => said() === "2/0", "the top is told again")
	} finally {
		await dispose()
	}
})

it("tells the end again once the newer rows it drew are let go", async () => {
	const { dispose } = mount(Window, { from: 0, to: 20, later: true })
	try {
		await expect.element(page.getByRole("region", { name: "Window" })).toBeVisible()
		const viewport = region("Window")
		const drawn = () => viewport.querySelectorAll("[data-anchor]").length
		// it opens at the end of its 20 rows
		await until(() => said() === "0/1", "the end is told")
		// the reader moves back, out of reach of both ends; newer rows draw below, and are let go again
		viewport.scrollTop = 300
		await frames(2)
		await click("Newer")
		await until(() => drawn() === 40, "newer rows draw below")
		await click("Let go")
		await until(() => drawn() === 20, "the newer rows are let go")
		viewport.scrollTop = viewport.scrollHeight
		await until(() => said() === "0/2", "the end is told again")
	} finally {
		await dispose()
	}
})

it("asks for the rows before a window too short to scroll, without the reader scrolling", async () => {
	const { dispose } = mount(Window, { from: 40, to: 43 })
	try {
		await expect.element(page.getByRole("region", { name: "Window" })).toBeVisible()
		// 120px of rows in a 240px view: the reader has no top to reach
		await until(() => said() === "1/0", "the top is told as the view opens")
		await frames(4)
		expect(said()).toBe("1/0")
	} finally {
		await dispose()
	}
})
