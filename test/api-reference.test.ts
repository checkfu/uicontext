import { beforeAll, describe, expect, it } from "vitest"
import { buildApi } from "../scripts/api-reference.ts"

describe("API reference", () => {
	// one TypeScript program for both tests: building it takes seconds, longer when the suite runs alongside
	let api: ReturnType<typeof buildApi>
	beforeAll(() => {
		api = buildApi()
	}, 120_000)

	it("documents the props and events of the record views", () => {
		const board = api["board"]?.entries.find((entry) => entry.name === "Board")
		expect(board?.props.map((row) => row.name)).toContain("records")
		expect(board?.props.map((row) => row.name)).toContain("view")
		expect(board?.events.map((row) => row.name)).toContain("RequestedEdit")
		expect(board?.events.map((row) => row.name)).toContain("RequestedView")
		expect(api["board"]?.files).toContain("src/ui/uicontext/components/Board.ts")
		// a calendar lists only what it emits, each taken from the shared set with its payload
		const calendar = api["calendar"]?.entries.find((entry) => entry.name === "Calendar")
		expect(calendar?.events.map((row) => row.name)).toEqual(["RequestedEdit", "RequestedOpen", "RequestedCreate", "RequestedMonth"])
		expect(calendar?.events.find((row) => row.name === "RequestedOpen")?.type).toBe("{ item: string }")
		const events = (slug: string, name: string) => api[slug]?.entries.find((entry) => entry.name === name)?.events.map((row) => row.name)
		expect(events("gallery", "Gallery")).toEqual(["RequestedOpen", "RequestedCreate"])
		expect(events("timeline", "Timeline")).toEqual(["RequestedEdit", "RequestedOpen", "RequestedRange", "RequestedScale", "RequestedDependency"])
	})

	it("lists the fields of the data a prop takes, and a component finished from a core file", () => {
		const entry = (slug: string, name: string) => api[slug]?.entries.find((e) => e.name === name)
		const message = entry("conversation", "ConversationMessage")
		expect(message?.kind).toBe("type")
		expect(message?.props.map((row) => row.name)).toEqual(expect.arrayContaining(["id", "actor", "body", "streaming", "steps"]))
		expect(entry("conversation", "ToolCall")?.kind).toBe("type")
		// an interface the props take, as a table's columns
		expect(entry("table", "Column")?.props.map((row) => row.name)).toEqual(["key", "heading", "cell", "numeric", "rowHeader", "nowrap", "optional", "style"])
		// `Html.component(CommandMenuLogic)`: props and events from the core's definition
		expect(entry("command-menu", "CommandMenu")?.props.map((row) => row.name)).toContain("commands")
		expect(entry("command-menu", "CommandItem")?.props.map((row) => row.name)).toContain("shortcut")
		expect(entry("composer", "Composer")?.events.map((row) => row.name)).toContain("RequestedSend")
	})

	it("shows the values a type stands for, not how it's written", () => {
		const rows = (slug: string, name: string) => api[slug]?.entries.find((entry) => entry.name === name)?.props ?? []
		const type = (slug: string, name: string, prop: string) => rows(slug, name).find((row) => row.name === prop)?.type
		// a Schema of literals imported from another file
		expect(type("button", "Button", "size")).toBe(`"sm" | "md" | "lg"`)
		// type parameters read as their constraint, and the message type as Message
		expect(type("app-frame", "AppFrame", "main")).toBe("View.Input")
		expect(type("dialog", "Dialog", "onSubmit")).toBe("Message")
		expect(type("tabs", "Tabs", "onChange")).toBe("(value: string) => Message")
		// an `…Options` interface a function takes isn't listed again on its own
		expect(api["input"]?.entries.map((entry) => entry.name)).toEqual(["Input", "Select", "Textarea", "InputGroup", "FormField"])
	}, 30_000)

	it("lists the var groups a caller can theme, from what the item installs", () => {
		// only the item's own groups: Button's are on Button's page, not on every page that installs it
		expect(api["board"]?.styling).toEqual([{ name: "boardVars", description: expect.stringContaining("createTheme") as string, vars: [expect.objectContaining({ name: "columnWidth", default: "300px" }), expect.objectContaining({ name: "columnBackground", default: "color.raised" }), expect.objectContaining({ name: "cardBackground" })] }])
		expect(api["button"]?.styling.map((group) => group.name)).toEqual(["buttonTone", "buttonPrimary"])
		expect(api["chart-foundations"]?.styling.map((group) => group.name)).toEqual(["chart", "series"])
		expect(api["line-chart"]?.styling).toEqual([])
		// groups the kit uses internally, such as the app shell's, aren't listed
		expect(api["app-shell"]?.styling).toEqual([])
	})

	it("documents a piece only on Native from its views, with what its native item installs", () => {
		const grouped = api["grouped-list"]
		expect(grouped?.entries.map((entry) => entry.name)).toEqual(["GroupedList", "GroupedSection", "GroupedRow"])
		expect(grouped?.entries.find((entry) => entry.name === "GroupedRow")?.props.map((row) => row.name)).toContain("onPress")
		expect(grouped?.dependencies).toContain("react-native-svg")
		expect(api["tab-bar"]?.files).toContain("src/ui/uicontext/components/layout/stack.ts")
	})
})
