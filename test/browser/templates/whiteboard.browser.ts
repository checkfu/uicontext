import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Whiteboard } from "../../../src/templates/whiteboard/App.ts"
import { BoardRoute } from "../../../src/templates/whiteboard/routes.ts"
import { SampleLatency, SampleOutage } from "../../../src/templates/shared/sample.ts"
import { mount, until } from "../harness.ts"

// The whiteboard opens on the team's boards; a board says so, with Try again, when its server doesn't answer.

let dispose = async () => {}
afterEach(() => dispose())

describe("whiteboard template", () => {
	it("opens on the team's boards, and a board opens from the list", async () => {
		const mounted = mount(Whiteboard, {}, { width: 1280, height: 800, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		await until(() => mounted.root.querySelector('input[aria-label="Search boards"]') !== null, "the list of boards shows")
		const open = [...mounted.root.querySelectorAll<HTMLElement>("button")].find((b) => (b.getAttribute("aria-label") ?? "").startsWith("Sprint 14 retro,"))
		expect(open).toBeDefined()
		await userEvent.click(open!)
		await until(() => mounted.root.querySelector('input[aria-label="Search boards"]') === null && mounted.root.querySelector('[data-shape="title"]') !== null, "the board opens")
	})

	it("says so when the board can't load", async () => {
		const mounted = mount(Whiteboard, { route: BoardRoute.Board({ params: { id: "retro" }, search: {} }) }, { width: 1280, height: 800, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(SampleOutage, true)) })
		dispose = mounted.dispose
		const alerts = () => [...mounted.root.querySelectorAll('[role="alert"]')].map((a) => a.textContent ?? "")
		await until(() => alerts().some((a) => a.includes("Couldn’t load this board.")), "the failure shows")
		const retry = [...mounted.root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent === "Try again")
		expect(retry).toBeDefined()
		await userEvent.click(retry!)
		await until(() => alerts().some((a) => a.includes("Couldn’t load this board.")), "it fails again, and says so again")
	})
})
