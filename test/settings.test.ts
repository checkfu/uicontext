import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { SettingList, type SettingItem } from "../src/SettingList.ts"
import { SettingsBody, SettingsSection } from "../src/Settings.ts"
import { run, ssr } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

// K-SETTINGS: a settings page's layout, and rows of switches and choices that ask for each change, with
// read-only reasons, and an agent contract whose every change names the row's current value.

const HostMessage = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })

const items: ReadonlyArray<SettingItem> = [
	{ id: "dm", label: "Direct messages", description: "People can message the agent directly.", whenOff: "DMs to it are refused.", on: true },
	{ id: "model", label: "Model", options: [{ value: "fast", label: "Fast" }, { value: "deep", label: "Deep" }], value: "fast" },
	{ id: "export", label: "Exports", on: false, readOnly: "Only the Owner can change this." },
]

const Host = Html.component({
	name: "Host",
	props: Schema.Struct({ readOnly: Schema.optional(Schema.String) }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }) },
	view: (h, model) =>
		SettingsBody(h, {
			title: "Settings",
			lead: "How the agent works here.",
			children: [
				SettingsSection(h, {
					title: "Behavior",
					description: "What it may do.",
					children: [
						SettingList(h, {
							props: { label: "Behavior", agentId: "behavior", items, readOnly: h.props.readOnly },
							onEmit: {
								RequestedSwitch: ({ id, on }) => HostMessage.Heard({ event: `${id}=${on}` }),
								RequestedOpen: () => undefined, RequestedChoice: ({ id, value }) => HostMessage.Heard({ event: `${id}=${value}` }),
							},
						}),
					],
				}),
				h.output.children(model.heard.join(" ")),
			],
		}),
})

const heard = (root: TestHost.TestRoot<any, any, any, any>) => Locator.textOf(root.get(Locator.tag("output")))

describe("K-SETTINGS", () => {
	it("renders a titled page, a labelled section, switches as role=switch and choices as a select", async () => {
		const html = await ssr(Host, {})
		expect(html).toMatch(/<h1[^>]*>Settings<\/h1>/u)
		expect(html).toMatch(/<section aria-labelledby="settings-behavior"/u)
		expect(html).toMatch(/<h2 id="settings-behavior"/u)
		expect(html.match(/role="switch"/gu)).toHaveLength(2)
		expect(html).toContain("<select")
		expect(html).toContain("Only the Owner can change this.")
		// the locked row is disabled and says why through aria-describedby
		expect(html).toMatch(/aria-describedby="[^"]*-r"[^>]*disabled|disabled[^>]*aria-describedby="[^"]*-r"/u)
	})

	it("asks for each change, and asks nothing for a locked row", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, {})
				yield* TestHost.settle
				const [dm, exports] = root.all(Locator.attr("role", "switch"))
				Locator.fire(dm!, "change", { checked: false })
				Locator.fire(root.get(Locator.tag("select")), "change", { value: "deep" })
				Locator.fire(exports!, "change", { checked: true })
				yield* TestHost.settle
				expect(heard(root)).toBe("dm=false model=deep")
			}),
		))

	it("lets agents change a row only against its current value, and refuses a locked or mistyped one", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act } = yield* withAgent(Host, {}, { allow: ["SettingList.*"], confirm: true })
				const list = yield* snapshot("behavior")
				expect(list.state[1]).toEqual({ id: "model", label: "Model", value: "fast", options: ["fast", "deep"], readOnly: null })
				const stale = yield* act([
					{ id: "behavior", action: "Picked", input: { id: "model", value: "deep" }, target: { id: "model", value: "deep" } },
				])
				expect(stale.results[0].error).toBeDefined()
				const wrongKind = yield* act([
					{ id: "behavior", action: "Toggled", input: { id: "model", on: true }, target: { id: "model", value: "fast" } },
				])
				expect(wrongKind.results[0].error).toContain("is a choice")
				const locked = yield* act([
					{ id: "behavior", action: "Toggled", input: { id: "export", on: true }, target: { id: "export", value: "off" } },
				])
				expect(locked.results[0].error).toContain("Only the Owner")
			}),
		))

	it("says once, above the list, why nothing can change", async () => {
		const html = await ssr(Host, { readOnly: "Only admins can change these." })
		expect(html).toContain("Only admins can change these.")
		expect(html.match(/disabled/gu)?.length).toBeGreaterThanOrEqual(3)
	})
})
