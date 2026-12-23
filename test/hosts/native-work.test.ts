import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { WorkRailOptions as WebWorkRailOptions } from "../../src/WorkRail.ts"
import type { CommandCards as WebCommandCards, PluginMenuOptions as WebPluginMenuOptions } from "../../src/PluginMenu.ts"
import type { ModePickerOptions as WebModePickerOptions } from "../../src/ModePicker.ts"
import { WorkRail, type WorkRailCard, type WorkRailOptions } from "../../src/native/WorkRail.ts"
import { CommandCards, type CommandCardsOptions, type PluginMenuOptions } from "../../src/native/PluginMenu.ts"
import type { ModePickerOptions } from "../../src/native/ModePicker.ts"
import { pluginMenuEntries, pluginMenuPicked, pluginMenuToggled } from "../../src/PluginMenu.core.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { localeSource } from "../../src/locale/key.ts"
import { role, styleOf, type Accepts, parity } from "./native.ts"

// An agent's task pieces on a phone: the rail beside a task, the composer's + menu and its commands,
// and the mode picker. The browser's tests cover the same pieces there.

// `style` is StyleX's
parity<Accepts<WorkRailOptions<never>, Omit<WebWorkRailOptions<never>, "style">>>(true)
parity<Accepts<PluginMenuOptions<never>, WebPluginMenuOptions<never>>>(true)
parity<Accepts<CommandCardsOptions<never>, Omit<Parameters<typeof WebCommandCards<never>>[1], "style">>>(true)
parity<Accepts<ModePickerOptions<never>, WebModePickerOptions<never>>>(true)

const Message = UiSchema.TaggedEnum({ Toggled: { card: Schema.String, open: Schema.Boolean }, Opened: { id: Schema.String }, Picked: { command: Schema.String } })
type Message = typeof Message.Type

const rail = (h: Native.H<Message>, open: ReadonlyArray<WorkRailCard>) =>
	WorkRail(h, {
		progress: [
			{ id: "p1", label: "Read the data room", status: "done" },
			{ id: "p2", label: "Add the forecast slide", status: "in-progress" },
			{ id: "p3", label: "Check the style", status: "not-started" },
		],
		outputs: [
			{ id: "deck", name: "Plan.pptx", detail: "Slides · 9 slides", onOpen: Message.Opened({ id: "deck" }) },
			{ id: "sheet", name: "Forecast.xlsx", generating: true, onOpen: Message.Opened({ id: "sheet" }) },
		],
		context: { connectors: [{ id: "files", name: "Files", mark: { letter: "F", tone: "blue" }, access: "Allowed" }], folder: "Halden / Data room" },
		open,
		onToggle: (card, open) => Message.Toggled({ card, open }),
	})

const Harness = Native.component({
	name: "Harness",
	props: Schema.Struct({ draw: Schema.Literals(["rail", "cards"]) }),
	model: Schema.Struct({ open: Schema.Array(Schema.String), last: Schema.String }),
	message: Message,
	reads: { theme: themeSource, locale: localeSource },
}).make({
	init: () => ({ open: ["progress"], last: "" }),
	update: {
		Toggled: ($, { card, open }) => $.evolve({ open: (all) => (open ? [...all, card] : all.filter((c) => c !== card)) }),
		Opened: ($, { id }) => $.evolve({ last: `opened ${id}` }),
		Picked: ($, { command }) => $.evolve({ last: `picked ${command}` }),
	},
	view: (h, model) => h.view.children(
		h.text.children(model.last),
		h.props.draw === "rail"
			? rail(h, model.open as ReadonlyArray<WorkRailCard>)
			: CommandCards(h, {
				commands: [{ plugin: "sales", pluginName: "Sales", name: "account-plan", description: "Update an account deck" }],
				row: true,
				onSelect: (_plugin, command) => Message.Picked({ command }),
			}),
	),
})

describe("native work pieces", () => {
	it("WorkRail: cards fold, the plan reads its steps, outputs open unless still being made", () => {
		const s = Scene.start(Harness, { draw: "rail" })
		const progress = role("button", { name: "Progress, 1 of 3" })
		expect(styleOf(s.get(progress)).accessibilityState).toEqual({ expanded: true })
		s.expect(Locator.text("Add the forecast slide")).toExist()
		s.expect(Locator.text("Plan.pptx", { exact: false })).toBeAbsent()

		s.fire(role("button", { name: "Outputs, 2" }), "press", { x: 0, y: 0 })
		s.fire(role("button", { name: "Plan.pptx, Slides · 9 slides" }), "press", { x: 0, y: 0 })
		s.expect(Locator.text("opened deck")).toExist()
		expect(styleOf(s.get(role("button", { name: "Forecast.xlsx, Making it…" }))).accessibilityState).toEqual({ disabled: true, selected: false })

		s.fire(progress, "press", { x: 0, y: 0 })
		s.expect(Locator.text("Add the forecast slide")).toBeAbsent()
	})

	it("CommandCards: a tap picks the command", () => {
		const s = Scene.start(Harness, { draw: "cards" })
		s.fire(role("button", { name: "/account-plan, Update an account deck, Sales plugin" }), "press", { x: 0, y: 0 })
		s.expect(Locator.text("picked account-plan")).toExist()
	})

	it("PluginMenu: connectors tick in and out, commands pick by plugin, as in the browser", () => {
		const options = {
			plugins: [{ id: "sales", name: "Sales", commands: [{ name: "call-prep", description: "Prep a call" }] }],
			connectors: [{ id: "mail", name: "Mail", included: true }, { id: "crm", name: "CRM", included: false, disconnected: true }],
			onCommand: (plugin: string, command: string) => `${plugin}/${command}`,
			onConnector: (id: string, included: boolean) => `${id}:${included}`,
		}
		const [connectors, plugins] = pluginMenuEntries(options)
		expect(connectors).toMatchObject({ _tag: "Submenu", entries: [{ _tag: "Checkbox", label: "Mail", checked: true }, { _tag: "Checkbox", label: "CRM", disabled: true, description: "Not connected" }] })
		expect(plugins).toMatchObject({ _tag: "Submenu", entries: [{ _tag: "Label", label: "Sales" }, { _tag: "Item", label: "/call-prep" }] })
		expect(pluginMenuPicked(options, "command:sales:call-prep")).toBe("sales/call-prep")
		expect(pluginMenuToggled(options, "connector:mail", false)).toBe("mail:false")
		expect(pluginMenuPicked(options, "manage")).toBeUndefined()
	})
})
