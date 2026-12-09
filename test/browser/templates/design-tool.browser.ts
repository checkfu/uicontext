import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { DesignTool } from "../../../src/templates/design-tool/App.ts"
import { DesignRoute } from "../../../src/templates/design-tool/routes.ts"
import { SampleLatency, SampleOutage } from "../../../src/templates/shared/sample.ts"
import { mount, until } from "../harness.ts"

// The design tool's home, the team's files, and the tool when its server doesn't answer: it says so,
// with Try again, instead of loading forever.

let dispose = async () => {}
afterEach(() => dispose())

describe("design tool template", () => {
	it("says so when the file can't load", async () => {
		const mounted = mount(DesignTool, { route: DesignRoute.File({ params: { file: "habit-app" } }) }, { width: 1440, height: 900, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(SampleOutage, true)) })
		dispose = mounted.dispose
		const alerts = () => [...mounted.root.querySelectorAll('[role="alert"]')].map((a) => a.textContent ?? "")
		await until(() => alerts().some((a) => a.includes("Couldn’t load this file.")), "the failure shows")
		const retry = [...mounted.root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent === "Try again")
		expect(retry).toBeDefined()
		await userEvent.click(retry!)
		await until(() => alerts().some((a) => a.includes("Couldn’t load this file.")), "it fails again, and says so again")
	})

	it("lists the team's files, drawn from their first pages, and opens one on its first page", async () => {
		const mounted = mount(DesignTool, {}, { width: 1280, height: 800, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const card = (id: string) => mounted.root.querySelector<HTMLElement>(`[data-file="${id}"]`)
		await until(() => card("habit-app") !== null, "the files show")
		expect(card("habit-app")!.querySelector("img")?.getAttribute("src")).toMatch(/^data:image\/svg\+xml/u)
		expect(card("icons")).toBeNull()
		const search = mounted.root.querySelector<HTMLInputElement>('input[type="search"]')!
		await userEvent.type(search, "landing")
		await until(() => card("habit-app") === null && card("landing") !== null, "a search narrows the files")
		await userEvent.clear(search)
		await until(() => card("habit-app") !== null, "every file again")
		await userEvent.click(card("habit-app")!)
		await until(() => mounted.root.querySelector("[data-design-file]") !== null, "the file opens")
		expect(mounted.root.textContent).toContain("Habit app — v2")
	})
})
