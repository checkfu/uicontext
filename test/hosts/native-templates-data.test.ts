import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"
import { addDays } from "../../src/dates/DateMath.ts"
import { AnalyticsNative } from "../../src/templates/analytics/native/App.ts"
import { AnalyticsRoute } from "../../src/templates/analytics/routes.ts"
import { Analytics } from "../../src/templates/analytics/services/Analytics.ts"
import { needsLook } from "../../src/templates/automation-builder/domain/Workflow.ts"
import { AutomationBuilderNative } from "../../src/templates/automation-builder/native/App.ts"
import { WorkflowRoute } from "../../src/templates/automation-builder/routes.ts"
import { Workflows } from "../../src/templates/automation-builder/services/Workflows.ts"
import { layerFacts } from "../../src/templates/design-tool/domain/Design.ts"
import { DesignToolNative } from "../../src/templates/design-tool/native/App.ts"
import { DesignRoute } from "../../src/templates/design-tool/routes.ts"
import { seedFile } from "../../src/templates/design-tool/services/seed.ts"
import { localDate, money } from "../../src/templates/saas-dashboard/components/format.ts"
import { DashboardNative } from "../../src/templates/saas-dashboard/native/App.ts"
import { DashboardRoute } from "../../src/templates/saas-dashboard/routes.ts"
import { Dashboard } from "../../src/templates/saas-dashboard/services/Dashboard.ts"
import { sampleNow } from "../../src/templates/shared/clock.ts"
import { launchWithFixture, SampleLatency, SampleOutage } from "../../src/templates/shared/sample.ts"
import { WhiteboardNative } from "../../src/templates/whiteboard/native/App.ts"
import { BoardRoute } from "../../src/templates/whiteboard/routes.ts"
import { seedBoards } from "../../src/templates/whiteboard/services/seed.ts"
import { headedBar, role, styleOf } from "./native.ts"
import { iconPaths } from "../../src/icons/paths.ts"

// The data and canvas templates on a phone, driven as a person would: the screens over the browser's
// routes, queries and sample services, on a native stack.

const fast = Layer.succeed(SampleLatency, 0)

const layers = (routes: Parameters<typeof RouterStack.layer>[0]) => Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer(routes), fast)

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<ReturnType<typeof layers>>>, routes: Parameters<typeof RouterStack.layer>[0]) =>
	effect.pipe(Effect.scoped, Effect.provide(layers(routes)), Effect.runPromise)

const press = { x: 0, y: 0 }

/** Where a world point is on screen, from the layer the camera moves and scales. */
const onScreen = (play: { readonly root: { readonly container: Locator.Node } }, x: number, y: number) => {
	const t = Locator.testId("canvas-world").all(play.root.container)[0]!.props?.["transform"] as ReadonlyArray<Record<string, number>>
	const z = t[2]!["scale"]!
	return { x: t[0]!["translateX"]! + x * z, y: t[1]!["translateY"]! + y * z }
}
const touch = (at: { readonly x: number; readonly y: number }, dx: number) => ({ x0: at.x, y0: at.y, moveX: at.x + dx, moveY: at.y, dx, dy: 0, vx: 0, vy: 0, numberActiveTouches: 1 })

/** The canvas fills the screen from its top left: a press waits until it reads that place. */
const canvasAtTop = Effect.map(TestDevice.TestDevice, (device) => device.setMeasure(() => ({ x: 0, y: 0, width: 390, height: 640 })))

describe("design tool on a phone", () => {
	it("says when the file can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				for (const path of ["/", "/files/habit-app"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: DesignRoute },
		))

	it("lists the team's files, finds one in a folder, renames, trashes and restores one, and opens another", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.expect(Locator.testId("file-habit-app")).toExist()
				// trashed files wait in the trash
				yield* play.expect(Locator.testId("file-icons")).toBeAbsent()
				// a folder narrows the list; a search looks in every folder
				yield* play.fire(Locator.testId("place-web"), "press", press)
				yield* play.expect(Locator.testId("file-landing")).toExist()
				yield* play.expect(Locator.testId("file-habit-app")).toBeAbsent()
				yield* play.fire(Locator.testId("file-search"), "input", { value: "habit" })
				yield* play.expect(Locator.testId("file-habit-app")).toExist()
				yield* play.fire(Locator.testId("file-search"), "input", { value: "" })
				yield* play.fire(Locator.testId("place-all"), "press", press)
				// a long press renames; a viewer's file has no rename
				yield* play.fire(Locator.testId("file-untitled"), "longPress", press)
				yield* play.fire(Locator.testId("rename-untitled"), "input", { value: "Settings screens" })
				yield* play.fire(Locator.testId("rename-untitled"), "submit", {})
				yield* play.expect(Locator.text("Settings screens")).toExist()
				yield* play.fire(role("button", { name: "Actions for Settings screens" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Move to trash" }), "press", press)
				yield* play.expect(Locator.testId("file-untitled")).toBeAbsent()
				yield* play.fire(Locator.testId("place-@trash"), "press", press)
				yield* play.fire(role("button", { name: "Actions for Settings screens" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Restore" }), "press", press)
				yield* play.expect(Locator.testId("file-untitled")).toBeAbsent()
				yield* play.fire(Locator.testId("place-all"), "press", press)
				yield* play.expect(Locator.testId("file-untitled")).toExist()
				yield* play.fire(role("button", { name: "Actions for Onboarding explorations" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Duplicate" }), "press", press)
				// its buttons are another file's components: the copy says they came in as frames
				yield* play.expect(Locator.testId("copied-note")).toExist()
				yield* play.fire(role("button", { name: "Actions for Marketing site — spring launch landing page, hero and pricing explorations" }), "press", press)
				yield* play.expect(role("menuitem", { name: "Rename" })).toBeAbsent()
				yield* play.expect(role("menuitem", { name: "Duplicate" })).toExist()
				// a team file the person isn't on says so, and opening it joins it as an editor
				yield* play.expect(role("button", { name: "Streak sharing, Team file · open to join" })).toExist()
				yield* play.fire(Locator.testId("file-streaks"), "press", press)
				yield* play.expect(role("heading", { name: "Share" })).toExist()
				yield* (yield* Router.Router).back
				yield* play.expect(role("button", { name: /^Streak sharing, Edited .* · Can edit$/u })).toExist()
				// a file opens on top of the list, on its first page
				yield* play.fire(Locator.testId("file-habit-app"), "press", press)
				yield* play.expect(role("heading", { name: "Cover" })).toExist()
			}),
			{ routes: DesignRoute },
		))

	it("opens the team's settings from the drawer, connects an app, lets an AI client in, adds a trigger and saves the month's limit", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Settings/u }), "press", press)
				// the large title, the bar and the groups share one gray ground
				const ground = (name: string, id: string) => {
					const title = role("heading", { name }).all(play.root.container).at(-1)!
					return [styleOf(title)["backgroundColor"], styleOf(Locator.testId(id).all(play.root.container)[0]!)["backgroundColor"]]
				}
				yield* play.expect(Locator.testId("settings-apps")).toExist()
				const [title, groups] = ground("Settings", "settings")
				expect(title).toBe(groups)
				yield* play.fire(Locator.testId("settings-apps"), "press", press)
				yield* play.fire(Locator.testId("connect-chat"), "press", press)
				yield* play.expect(Locator.testId("disconnect-chat")).toExist()
				yield* play.fire(role("button", { name: /Settings/u }), "press", press)
				// a grant for an AI client: its token shows once, and the index counts it
				yield* play.expect(role("link", { name: /AI clients, 1 allowed/u })).toExist()
				yield* play.fire(Locator.testId("settings-clients"), "press", press)
				yield* play.fire(Locator.testId("client-grant-name"), "input", { value: "Desktop assistant" })
				yield* play.fire(Locator.testId("client-grant-make"), "press", press)
				yield* play.expect(Locator.text("Token for Desktop assistant")).toExist()
				yield* play.fire(Locator.testId("client-token-done"), "press", press)
				yield* play.fire(role("button", { name: /Settings/u }), "press", press)
				yield* play.expect(role("link", { name: /AI clients, 2 allowed/u })).toExist()
				// triggers: pause one, then add a hook, whose secret shows once
				yield* play.fire(Locator.testId("settings-triggers"), "press", press)
				yield* play.fire(Locator.testId("pause-trigger-ready"), "press", press)
				yield* play.expect(Locator.testId("resume-trigger-ready")).toExist()
				yield* play.fire(Locator.testId("events-trigger-ready"), "press", press)
				yield* play.expect(Locator.text("“Streak freeze” labeled ready for design")).toExist()
				yield* play.fire(Locator.testId("trigger-label"), "input", { value: "Merged changes" })
				yield* play.fire(Locator.testId("trigger-add"), "press", press)
				yield* play.expect(Locator.text("Secret for Merged changes")).toExist()
				yield* play.expect(Locator.text("Merged changes", { exact: false })).toExist()
				yield* play.fire(Locator.testId("trigger-secret-done"), "press", press)
				yield* play.expect(Locator.testId("trigger-secret")).toBeAbsent()
				yield* play.fire(role("button", { name: /Settings/u }), "press", press)
				yield* play.fire(Locator.testId("settings-spend"), "press", press)
				yield* play.expect(Locator.text("Recent runs")).toExist()
				yield* play.fire(role("button", { name: /^Increase/u }), "press", press)
				yield* play.fire(Locator.testId("save-limit"), "press", press)
				yield* play.expect(Locator.text("812,400 of 1,100,000 tokens")).toExist()
			}),
			{ routes: DesignRoute },
		))

	it("opens a page from the drawer, picks a layer from the list, and reads its properties", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.expect(role("heading", { name: "Cover" })).toExist()
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Flows/u }), "press", press)
				yield* play.expect(role("heading", { name: "Flows" })).toExist()
				yield* play.fire(role("button", { name: "Layers" }), "press", press)
				// frames start closed: open one to reach its layers
				yield* play.fire(role("button", { name: "Open Onboarding / 1 Welcome" }), "press", press)
				yield* play.fire(Locator.testId("layer-welcome-title"), "press", press)
				yield* play.expect(Locator.text("Title")).toExist()
				yield* play.fire(role("button", { name: "Inspect" }), "press", press)
				yield* play.expect(role("heading", { name: "Position" })).toExist()
				yield* play.expect(Locator.text("Small steps,\nevery day")).toExist()
				yield* play.expect(Locator.text("Inter 700")).toExist()
				// the layer goes out as code, to share with a developer
				yield* play.expect(role("heading", { name: "Code" })).toExist()
				yield* play.fire(role("button", { name: "Share React" }), "press", press)
				// the fields edit the layer: X moves it, and the canvas shows it there
				yield* play.fire(Locator.testId("property-x"), "input", { value: "40" })
				yield* play.fire(Locator.testId("property-x"), "blur", {})
				expect(Locator.get(play.root.container, Locator.testId("shape-welcome-title"))!.props!["left"]).toBe(40)
			}),
			{ routes: DesignRoute },
		))

	it("moves and renames a page from a long press on it in the drawer", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.expect(role("heading", { name: "Cover" })).toExist()
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				const order = () => Locator.elements(play.root.container).filter((n) => n.props?.role === "link").map((n) => String(n.props?.accessibilityLabel ?? ""))
				expect(order().indexOf("Flows")).toBeGreaterThan(order().indexOf("Cover"))
				yield* play.fire(role("link", { name: "Flows" }), "longPress", press)
				yield* play.expect(role("menuitem", { name: "Open" })).toExist()
				yield* play.fire(role("menuitem", { name: "Move up" }), "press", press)
				yield* play.expect(role("menuitem", { name: "Move up" })).toBeAbsent()
				expect(order().indexOf("Flows")).toBeLessThan(order().indexOf("Cover"))
				yield* play.fire(role("link", { name: "Flows" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Rename…" }), "press", press)
				yield* play.fire(Locator.testId("drawer-name"), "input", { value: "User flows" })
				yield* play.fire(Locator.testId("drawer-name-save"), "press", press)
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.expect(role("link", { name: "User flows" })).toExist()
			}),
			{ routes: DesignRoute },
		))

	it("renames and deletes a folder from a long press on it in the drawer, and its files stay", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: "Website" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Rename…" }), "press", press)
				yield* play.fire(Locator.testId("drawer-name"), "input", { value: "Web" })
				yield* play.fire(Locator.testId("drawer-name-save"), "press", press)
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: "Web" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Delete folder…" }), "press", press)
				yield* play.expect(Locator.text("Delete the folder “Web”?")).toExist()
				yield* play.fire(role("button", { name: "Delete folder" }), "press", press)
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.expect(role("link", { name: "Web" })).toBeAbsent()
				yield* play.expect(role("link", { name: "Mobile app" })).toExist()
			}),
			{ routes: DesignRoute },
		))

	it("resets an instance's override, binds a field to a token and keeps the theme from page to page", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app/pages/flows?node=home-dark-card-0")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.fire(role("button", { name: "Inspect" }), "press", press)
				yield* play.expect(Locator.text("Fill changed")).toExist()
				yield* play.fire(Locator.testId("reset-fills"), "press", press)
				yield* play.expect(Locator.text("Fill changed")).toBeAbsent()
				const checked = (id: string) => (Locator.get(play.root.container, Locator.testId(id))!.props!["accessibilityState"] as { checked?: boolean }).checked
				yield* play.fire(Locator.testId("token-radius-radius/lg"), "press", press)
				expect(checked("token-radius-radius/lg")).toBe(true)
				// a corner takes radius tokens, not spacing ones
				yield* play.expect(Locator.testId("token-radius-space/4")).toBeAbsent()
				// typing over the field lets the token go
				yield* play.fire(Locator.testId("property-radius"), "input", { value: "4" })
				yield* play.fire(Locator.testId("property-radius"), "blur", {})
				expect(checked("token-radius-none")).toBe(true)
				yield* play.fire(Locator.testId("token-color/accent"), "press", press)
				expect(checked("token-color/accent")).toBe(true)
				yield* play.fire(role("button", { name: "Tokens" }), "press", press)
				yield* play.expect(Locator.text("color/streak")).toExist()
				yield* play.fire(role("radio", { name: "Dark" }), "press", press)
				yield* play.expect(Locator.text("#8C9EFF")).toExist()
				// another page keeps Dark
				yield* (yield* Router.Router).navigate("/files/habit-app/pages/components", { replace: true })
				yield* play.fire(Locator.inside(Locator.testId("canvas-components"), role("button", { name: "Tokens" })), "press", press)
				yield* play.expect(Locator.inside(Locator.testId("canvas-components"), Locator.text("#8C9EFF"))).toExist()
				// a theme past light and dark shows its own values
				yield* play.fire(Locator.inside(Locator.testId("canvas-components"), role("radio", { name: "Spring" })), "press", press)
				yield* play.expect(Locator.inside(Locator.testId("canvas-components"), Locator.text("#2F9E5B"))).toExist()
			}),
			{ routes: DesignRoute },
		))

	it("measures a layer's distances to its frame and to a layer beside it", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app/pages/flows?node=home-dark-card-0")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.fire(role("button", { name: "Inspect" }), "press", press)
				const said = () => String((Locator.get(play.root.container, Locator.testId("distances"))!.children[0] as { text?: string }).text)
				yield* play.expect(Locator.testId("distances")).toExist()
				// in its list, only the room below it
				expect(said()).toBe("↕ 208")
				// to the card under it: the gap between them
				yield* play.fire(Locator.testId("measure-home-dark-card-1"), "press", press)
				expect(said()).toMatch(/^↕ \d+$/u)
				expect(said()).not.toBe("↕ 208")
			}),
			{ routes: DesignRoute },
		))

	it("shows a saved version from the history, restores it as one edit and names a new one", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app/pages/flows")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				const undoOff = () => (Locator.get(play.root.container, role("button", { name: "Undo" }))!.props!["accessibilityState"] as { disabled?: boolean } | undefined)?.disabled === true
				expect(undoOff()).toBe(true)
				yield* play.fire(role("button", { name: "History" }), "press", press)
				yield* play.expect(Locator.text("Handoff — sprint 14")).toExist()
				// autosaves between named versions fold until opened
				yield* play.expect(Locator.text("2 autosaves")).toExist()
				yield* play.fire(Locator.testId("version-v-crit"), "press", press)
				yield* play.expect(Locator.text("Showing a saved version")).toExist()
				// set against the page now: what changed since, in words
				yield* play.fire(role("button", { name: "Compare with now" }), "press", press)
				yield* play.expect(role("button", { name: "Done comparing" })).toExist()
				yield* play.expect(Locator.text("4 changed")).toExist()
				yield* play.fire(role("radio", { name: "Now" }), "press", press)
				yield* play.fire(role("button", { name: "Done comparing" }), "press", press)
				yield* play.expect(Locator.text("4 changed")).toBeAbsent()
				yield* play.fire(role("button", { name: "Restore" }), "press", press)
				yield* play.expect(Locator.text("Showing a saved version")).toBeAbsent()
				expect(undoOff()).toBe(false)
				// the file as it is now, kept under a name
				yield* play.fire(role("button", { name: "History" }), "press", press)
				yield* play.fire(Locator.testId("version-name"), "input", { value: "Before handoff" })
				yield* play.fire(role("button", { name: "Save" }), "press", press)
				yield* play.expect(Locator.text("Before handoff")).toExist()
			}),
			{ routes: DesignRoute },
		))

	it("links a layer to a frame from its inspector and shows the links on the canvas", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app/pages/flows")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				const checked = (name: string) => (Locator.get(play.root.container, role("radio", { name }))!.props!["accessibilityState"] as { checked?: boolean }).checked
				yield* play.fire(role("button", { name: "Layers" }), "press", press)
				yield* play.fire(role("button", { name: "Open Onboarding / 1 Welcome" }), "press", press)
				yield* play.fire(Locator.testId("layer-welcome-title"), "press", press)
				yield* play.fire(role("button", { name: "Inspect" }), "press", press)
				yield* play.expect(role("heading", { name: "On tap, open" })).toExist()
				expect(checked("Nothing")).toBe(true)
				yield* play.fire(role("radio", { name: "Home — light" }), "press", press)
				// the links show, and the Links button says so
				const links = Locator.get(play.root.container, role("button", { name: "Links" }))!
				expect((links.props!["accessibilityState"] as { selected?: boolean }).selected).toBe(true)
				yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 50)))
				expect(checked("Home — light")).toBe(true)
				yield* play.fire(role("radio", { name: "Nothing" }), "press", press)
				yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 50)))
				expect(checked("Nothing")).toBe(true)
			}),
			{ routes: DesignRoute },
		))

	it("critiques a page, fixes a finding and makes a repeated color a token", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app/pages/flows")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.fire(role("button", { name: "Ask the agent" }), "press", press)
				yield* play.fire(role("button", { name: "Critique this page" }), "press", press)
				yield* play.expect(Locator.text("Streak is hard to read, in 3 places")).toExist()
				yield* play.fire(role("button", { name: /^Darken to #/u }), "press", press)
				yield* play.expect(Locator.text("Accepted")).toExist()
				yield* play.fire(role("button", { name: "Add color/habit" }), "press", press)
				yield* play.expect(Locator.text("Added color/habit")).toExist()
				yield* play.fire(role("button", { name: "Tokens" }), "press", press)
				yield* play.expect(Locator.text("color/habit")).toExist()
			}),
			{ routes: DesignRoute },
		))

	it("makes swatches drawn by hand one component from the critique", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app/pages/components")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.fire(role("button", { name: "Ask the agent" }), "press", press)
				yield* play.fire(role("button", { name: "Critique this page" }), "press", press)
				yield* play.expect(Locator.text("Make Swatch a component")).toExist()
				yield* play.fire(role("button", { name: "Make component" }), "press", press)
				yield* play.expect(Locator.text("Made Swatch a component")).toExist()
				yield* play.expect(Locator.testId("shape-swatch-1")).toBeAbsent()
			}),
			{ routes: DesignRoute },
		))

	it("takes a layer out of a main component, and its instances on another page follow", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app/pages/flows")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.expect(Locator.testId("shape-home-avatar:initials")).toExist()
				yield* (yield* Router.Router).navigate("/files/habit-app/pages/components?node=avatar-initials")
				yield* play.fire(role("button", { name: "Delete" }), "press", press)
				yield* (yield* Router.Router).navigate("/files/habit-app/pages/flows")
				yield* play.expect(role("heading", { name: "Flows" })).toExist()
				yield* play.expect(Locator.testId("shape-home-avatar:initials")).toBeAbsent()
			}),
			{ routes: DesignRoute },
		))

	it("renames, hides and reorders layers from the list", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.expect(role("heading", { name: "Cover" })).toExist()
				yield* play.fire(role("button", { name: "Layers" }), "press", press)
				const rows = () => Locator.elements(play.root.container).filter((n) => typeof n.props?.["testID"] === "string" && /^layer-(?!(?:name|lock|hide|forward|back)-)/u.test(n.props["testID"] as string)).map((n) => n.props!["testID"] as string)
				const first = rows()[0]!
				// a long press renames
				yield* play.fire(Locator.testId(first), "longPress", press)
				yield* play.fire(Locator.testId(`layer-name-${first.slice(6)}`), "input", { value: "Hero" })
				yield* play.fire(Locator.testId(`layer-name-${first.slice(6)}`), "submit", {})
				yield* play.expect(role("button", { name: "Hero" })).toExist()
				// hide shows as pressed
				yield* play.fire(role("button", { name: "Hide Hero" }), "press", press)
				yield* play.expect(role("button", { name: "Show Hero" })).toExist()
				// a selected row sends its layer back: it moves down the list
				yield* play.fire(role("button", { name: "Open Hero" }), "press", press)
				const child = rows()[1]!
				const name = Locator.get(play.root.container, Locator.testId(child))!.props!["accessibilityLabel"] as string
				yield* play.fire(Locator.testId(child), "press", press)
				yield* play.fire(role("button", { name: "Layers" }), "press", press)
				yield* play.fire(role("button", { name: `Send ${name} back` }), "press", press)
				expect(rows().indexOf(child)).toBe(2)
			}),
			{ routes: DesignRoute },
		))

	it("offers a page's exports as a group of rows over its layers", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.expect(role("heading", { name: "Cover" })).toExist()
				yield* play.fire(role("button", { name: "Layers" }), "press", press)
				yield* play.expect(role("button", { name: "Export page as SVG" })).toExist()
				yield* play.expect(role("button", { name: "Share page as PDF" })).toExist()
				// two rows of one group: a hairline between them
				const svg = Locator.get(play.root.container, Locator.testId("export-svg"))!
				const group = Locator.elements(play.root.container).find((n) => n.children?.includes(svg))!
				expect(group.children?.some((n) => n.props?.["testID"] === "share-pdf")).toBe(true)
				expect(group.children?.length).toBe(3)
			}),
			{ routes: DesignRoute },
		))

	it("leaves exports out of an empty page's layers", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/untitled")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.expect(role("button", { name: "Layers" })).toExist()
				yield* play.fire(role("button", { name: "Layers" }), "press", press)
				yield* play.expect(role("button", { name: "Export page as SVG" })).toBeAbsent()
			}),
			{ routes: DesignRoute },
		))

	it("searches the layers list", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.expect(role("heading", { name: "Cover" })).toExist()
				yield* play.fire(role("button", { name: "Layers" }), "press", press)
				const rows = () => Locator.elements(play.root.container).filter((n) => typeof n.props?.["testID"] === "string" && /^layer-(?!(?:name|lock|hide|forward|back)-)/u.test(n.props["testID"] as string))
				const all = rows().length
				const first = rows()[0]!.props!["accessibilityLabel"] as string
				yield* play.fire(Locator.testId("layers-search"), "input", { value: first.slice(0, 4).toUpperCase() })
				expect(rows().length).toBeGreaterThan(0)
				expect(rows().length).toBeLessThanOrEqual(all)
				yield* play.fire(Locator.testId("layers-search"), "input", { value: "no layer is called this" })
				yield* play.expect(Locator.text("No layers match.")).toExist()
				yield* play.fire(Locator.testId("layers-search"), "input", { value: "" })
				expect(rows().length).toBe(all)
			}),
			{ routes: DesignRoute },
		))

	it("makes images in the studio, adds one to the page, and cuts its background out on that layer", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.expect(role("heading", { name: "Cover" })).toExist()
				yield* play.fire(role("button", { name: "Ask the agent" }), "press", press)
				yield* play.expect(Locator.testId("image-studio")).toExist()
				yield* play.fire(Locator.testId("studio-prompt"), "input", { value: "dunes at dusk" })
				yield* play.fire(Locator.testId("make-images"), "press", press)
				yield* play.expect(Locator.text("Made 2 images. Nothing on the page changed.")).toExist()
				yield* play.fire(Locator.testId("add-studio-0-0-0"), "press", press)
				yield* play.expect(Locator.text("dunes at dusk")).toExist()
				yield* play.fire(role("button", { name: "Ask the agent" }), "press", press)
				// what was made is still there after the sheet closed
				yield* play.expect(Locator.testId("add-studio-0-0-1")).toExist()
				yield* play.fire(role("button", { name: "Remove background" }), "press", press)
				yield* play.expect(Locator.text("Working on dunes at dusk.")).toExist()
				yield* play.fire(Locator.testId("make-images"), "press", press)
				yield* play.expect(Locator.text("Background removed. Add it to the page or use it on the layer.")).toExist()
				yield* play.fire(Locator.testId("use-studio-2-0-0"), "press", press)
				yield* play.expect(Locator.testId("image-studio")).toBeAbsent()
			}),
			{ routes: DesignRoute },
		))

	it("edits part of a made image, and fills a frame with a picture", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.expect(role("heading", { name: "Cover" })).toExist()
				yield* play.fire(role("button", { name: "Ask the agent" }), "press", press)
				yield* play.fire(Locator.testId("studio-prompt"), "input", { value: "dunes at dusk" })
				yield* play.fire(Locator.testId("make-images"), "press", press)
				yield* play.fire(Locator.testId("add-studio-0-0-0"), "press", press)
				yield* play.fire(role("button", { name: "Ask the agent" }), "press", press)
				// Edit: the whole picture, or only the squares tapped
				yield* play.fire(role("button", { name: "Edit" }), "press", press)
				yield* play.expect(Locator.text("Changes the whole image. Tap squares to change only part.")).toExist()
				yield* play.fire(Locator.testId("area-cell-0"), "press", press)
				yield* play.fire(Locator.testId("area-cell-1"), "press", press)
				yield* play.expect(Locator.text("Changes top left, top.")).toExist()
				yield* play.fire(Locator.testId("studio-prompt"), "input", { value: "a purple sky" })
				yield* play.fire(Locator.testId("make-images"), "press", press)
				yield* play.expect(Locator.text("Edited a copy. Add it to the page or use it on the layer.")).toExist()
				yield* play.fire(Locator.testId("use-studio-2-0-0"), "press", press)
				yield* play.expect(Locator.testId("image-studio")).toBeAbsent()
				// Fill layer: a frame takes a picture over its fills
				yield* play.fire(role("button", { name: "Layers" }), "press", press)
				yield* play.fire(Locator.testId("layer-cover"), "press", press)
				yield* play.fire(role("button", { name: "Ask the agent" }), "press", press)
				yield* play.fire(role("button", { name: "Fill layer" }), "press", press)
				yield* play.expect(Locator.text("Filling Cover.")).toExist()
				yield* play.fire(Locator.testId("studio-prompt"), "input", { value: "dunes" })
				yield* play.fire(Locator.testId("make-images"), "press", press)
				yield* play.expect(Locator.text("Made 2 pictures. Fill the layer with one.")).toExist()
				yield* play.fire(Locator.testId("use-studio-3-0-0"), "press", press)
				yield* play.expect(Locator.testId("image-studio")).toBeAbsent()
				// the frame draws the picture, cropped to it
				const frame = Locator.testId("shape-cover").all(play.root.container)[0]!
				expect(Locator.elements(frame).some((n) => JSON.stringify(n.props?.["source"] ?? "").includes("data:image/png"))).toBe(true)
			}),
			{ routes: DesignRoute },
		))

	it("asks the agent for a screen, discards one frame and keeps the rest", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.expect(role("heading", { name: "Cover" })).toExist()
				yield* play.fire(role("button", { name: "Ask the agent" }), "press", press)
				yield* play.fire(Locator.testId("agent-prompt"), "input", { value: "a paywall" })
				yield* play.fire(role("button", { name: "Design it" }), "press", press)
				yield* play.expect(Locator.text("3 frames to review")).toExist()
				// the plan in the agent's sheet: every frame drawn
				yield* play.fire(role("button", { name: "Ask the agent" }), "press", press)
				yield* play.expect(Locator.text("Plan · 3 of 3 frames")).toExist()
				yield* play.fire(role("button", { name: "Discard Paywall / Light" }), "press", press)
				yield* play.expect(Locator.text("2 frames to review")).toExist()
				yield* play.expect(role("button", { name: "Keep Paywall / Light" })).toBeAbsent()
				yield* play.fire(role("button", { name: "Keep" }), "press", press)
				yield* play.expect(Locator.text("2 frames to review")).toBeAbsent()
				yield* play.expect(role("button", { name: "Keep Paywall / Dark" })).toBeAbsent()
			}),
			{ routes: DesignRoute },
		))

	it("keeps one of the agent's variations and reverts the others", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.expect(role("heading", { name: "Cover" })).toExist()
				yield* play.fire(role("button", { name: "Ask the agent" }), "press", press)
				yield* play.fire(Locator.testId("agent-prompt"), "input", { value: "a paywall" })
				yield* play.fire(role("button", { name: "Design it" }), "press", press)
				yield* play.expect(Locator.text("3 frames to review")).toExist()
				// the run's summary in the bar opens its sheet
				yield* play.fire(Locator.testId("agent-summary"), "press", press)
				yield* play.expect(Locator.text("3 variations")).toExist()
				yield* play.fire(Locator.testId("keep-only-cover-ask-0-1"), "press", press)
				yield* play.expect(Locator.text("3 frames to review")).toBeAbsent()
				yield* play.expect(role("button", { name: "Keep Paywall / Light" })).toBeAbsent()
				yield* play.expect(Locator.testId("shape-cover-ask-0-0")).toBeAbsent()
				yield* play.expect(Locator.testId("shape-cover-ask-0-1")).toExist()
			}),
			{ routes: DesignRoute },
		))

	it("zooms, selects a layer with a tap, moves it with a drag, and undoes the move", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* canvasAtTop
				yield* play.expect(role("heading", { name: "Cover" })).toExist()
				const canvas = Locator.testId("canvas")
				yield* play.fire(canvas, "layout", { layout: { x: 0, y: 0, width: 390, height: 600 } })
				const zoom = () => Locator.textOf(Locator.testId("canvas-zoom").all(play.root.container)[0]!)
				// one line however large the text: it wrapped "%" under the figure
				expect(Locator.testId("canvas-zoom").all(play.root.container)[0]!.props?.["numberOfLines"]).toBe(1)
				const before = zoom()
				yield* play.fire(role("button", { name: "Zoom in" }), "press", press)
				const zoomed = parseInt(zoom())
				expect(zoomed).toBeGreaterThan(parseInt(before))
				yield* play.fire(role("button", { name: /, Zoom to fit$/u }), "press", press)
				expect(parseInt(zoom())).toBeLessThan(zoomed)
				// where a world point is on screen, from the layer the camera moves and scales
				const onScreen = (x: number, y: number) => {
					const t = Locator.testId("canvas-world").all(play.root.container)[0]!.props?.["transform"] as ReadonlyArray<Record<string, number>>
					const z = t[2]!["scale"]!
					return { x: t[0]!["translateX"]! + x * z, y: t[1]!["translateY"]! + y * z, z }
				}
				const shapes = seedFile.pages[0]!.shapes
				const cover = shapes.find((s) => s.parent === undefined || s.parent === null)!
				const child = shapes.find((s) => s.parent === cover.id && s.kind !== "group")!
				const at = onScreen(child.x + child.w / 2, child.y + child.h / 2)
				const touch = (dx: number) => ({ x0: at.x, y0: at.y, moveX: at.x + dx, moveY: at.y, dx, dy: 0, vx: 0, vy: 0, numberActiveTouches: 1 })
				yield* play.fire(canvas, "panStart", touch(0))
				yield* play.fire(canvas, "panEnd", touch(0))
				yield* play.expect(role("button", { name: "Inspect" })).toExist()
				const left = () => Locator.testId(`shape-${child.id}`).all(play.root.container)[0]!.props?.["left"] as number
				const x0 = left()
				yield* play.fire(canvas, "panStart", touch(0))
				yield* play.fire(canvas, "pan", touch(40))
				yield* play.fire(canvas, "panEnd", touch(40))
				expect(left()).toBeCloseTo(x0 + Math.round(40 / at.z), 0)
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				expect(left()).toBeCloseTo(x0)
				yield* play.fire(role("button", { name: "Deselect" }), "press", press)
				yield* play.expect(role("button", { name: "Inspect" })).toBeAbsent()
			}),
			{ routes: DesignRoute },
		))

	it("says when Paste finds nothing, as when the phone won't hand over another app's copy", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* canvasAtTop
				yield* play.expect(role("heading", { name: "Cover" })).toExist()
				const canvas = Locator.testId("canvas")
				yield* play.fire(canvas, "layout", { layout: { x: 0, y: 0, width: 390, height: 600 } })
				// a finger held still on an empty spot opens the menu
				const empty = { x0: 20, y0: 20, moveX: 20, moveY: 20, dx: 0, dy: 0, vx: 0, vy: 0, numberActiveTouches: 1 }
				yield* play.fire(canvas, "panStart", empty)
				yield* Effect.sleep("600 millis")
				yield* play.fire(canvas, "panEnd", empty)
				yield* play.expect(Locator.text("Select all")).toExist()
				yield* play.fire(role("menuitem", { name: "Paste" }), "press", press)
				yield* play.expect(Locator.text("To paste from another app, allow it in Settings.")).toExist()
				yield* play.fire(role("button", { name: "OK" }), "press", press)
				yield* play.expect(Locator.testId("empty-paste")).toBeAbsent()
			}),
			{ routes: DesignRoute },
		))

	it("reads a layer's comments and replies, mentioning a collaborator", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/files/habit-app")
				const play = yield* Play.make(DesignToolNative, RouterStack.props(DesignRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Flows/u }), "press", press)
				yield* play.fire(role("button", { name: /^Tom Okafor: Copy approved ✓/u }), "press", press)
				// Comments, History and Links stand beside the canvas, not at the end of the tools' scroll
				const toolbar = Locator.get(play.root.container, role("toolbar"))!
				for (const name of [/^Comments, \d+ open$/u, /^History$/u, /^Links$/u]) {
					yield* play.expect(role("button", { name })).toExist()
					expect(role("button", { name }).all(toolbar)).toHaveLength(0)
				}
				yield* play.fire(role("button", { name: /^Comments, \d+ open$/u }), "press", press)
				yield* play.expect(Locator.text("Copy approved ✓")).toExist()
				// the box is the kit's editor: type into its line, pick the collaborator from its chips
				const line = Locator.testId("block-comment-box-t-copy.0-0")
				yield* play.fire(line, "focus", {})
				yield* play.fire(line, "input", { value: "@Pri" })
				yield* play.fire(role("button", { name: "Priya Iyer" }), "press", press)
				yield* play.fire(line, "input", { value: "@Priya Iyer shipping this copy." })
				yield* play.fire(Locator.testId("post-t-copy"), "press", press)
				yield* play.expect(Locator.text("@Priya Iyer shipping this copy.")).toExist()
			}),
			{ routes: DesignRoute },
		))

	it("lists a text layer's properties, relative to its frame", () => {
		const flows = seedFile.pages.find((p) => p.id === "flows")!.shapes
		const title = flows.find((s) => s.id === "welcome-title")!
		const frame = flows.find((s) => s.id === "welcome")!
		const facts = layerFacts(title, frame)
		expect(facts.map((s) => s.title)).toEqual(["Position", "Layout", "Appearance", "Text color", "Text"])
		expect(facts[0]!.facts).toEqual([{ term: "X", value: "32" }, { term: "Y", value: "470" }])
		expect(facts.at(-1)!.facts[0]).toEqual({ term: "Content", value: "Small steps,\nevery day" })
	})
})

// ---- Analytics ----------------------------------------------------------------------------------------

// the test clock moves only when a journey says, so a search's debounce is a step: `wait(250)`
const clocked = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<ReturnType<typeof layers>> | TestClock.TestClock>, routes: Parameters<typeof RouterStack.layer>[0]) =>
	effect.pipe(Effect.scoped, Effect.provide(Layer.merge(layers(routes), TestClock.layer())), Effect.runPromise)

const wait = (ms: number) => TestClock.adjust(`${ms} millis`)

/** The most recently seen person, as the sample service starts. */
const someone = await Effect.gen(function* () {
	const analytics = yield* Analytics
	return (yield* analytics.users({ query: "", page: 1, pageSize: 1, segment: [], sort: "lastSeen" })).rows[0]!
}).pipe(Effect.provide(Analytics.sample.pipe(Layer.provide(fast))), Effect.runPromise)

const topSpender = await Effect.gen(function* () {
	const analytics = yield* Analytics
	return (yield* analytics.users({ query: "", page: 1, pageSize: 1, segment: [], sort: "revenue" })).rows[0]!
}).pipe(Effect.provide(Analytics.sample.pipe(Layer.provide(fast))), Effect.runPromise)

describe("analytics on a phone", () => {
	it("says when the overview, funnels, people, events or settings can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AnalyticsNative, RouterStack.props(AnalyticsRoute))
				for (const path of ["/", "/funnels", "/users", "/events", "/settings"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: AnalyticsRoute },
		))

	it("reads a day on the overview, narrows every report to it, and goes back to the period", () =>
		clocked(
			Effect.gen(function* () {
				const play = yield* Play.make(AnalyticsNative, RouterStack.props(AnalyticsRoute))
				yield* play.expect(role("heading", { name: "Overview" })).toExist()
				yield* play.expect(Locator.text("Visitors")).toExist()
				yield* play.expect(Locator.testId("overview-chart")).toExist()
				yield* play.fire(role("button", { name: /^[^:]*\b29\b[^:]*: Revenue/u }), "press", press)
				yield* play.fire(role("button", { name: /^See only /u }), "press", press)
				yield* play.expect(role("button", { name: "Back to the period" })).toExist()
				yield* play.fire(role("button", { name: "Back to the period" }), "press", press)
				yield* play.expect(role("button", { name: "Back to the period" })).toBeAbsent()
			}),
			{ routes: AnalyticsRoute },
		))

	it("picks a period without the period before, and segments by two countries and a device", () =>
		clocked(
			Effect.gen(function* () {
				const play = yield* Play.make(AnalyticsNative, RouterStack.props(AnalyticsRoute))
				yield* play.expect(Locator.text("Period before")).toExist()
				yield* play.fire(role("button", { name: /^Period, /u }), "press", press)
				yield* play.fire(role("switch", { name: "Compare with the period before" }), "change", { checked: false })
				// a preset applies at once
				yield* play.fire(role("button", { name: "Last 7 days" }), "press", press)
				yield* play.expect(Locator.text("Period before")).toBeAbsent()

				yield* play.fire(Locator.testId("segment"), "press", press)
				yield* play.fire(role("checkbox", { name: "Germany" }), "press", press)
				yield* play.fire(role("checkbox", { name: "France" }), "press", press)
				yield* play.fire(role("checkbox", { name: "Mobile" }), "press", press)
				yield* play.fire(role("button", { name: "Done" }), "press", press)
				yield* play.expect(Locator.text("Country: Germany, France")).toExist()
				yield* play.expect(Locator.text("Device: Mobile")).toExist()
				yield* play.expect(role("button", { name: "Segment (2)" })).toExist()
			}),
			{ routes: AnalyticsRoute },
		))

	it("narrows to a source, then opens an event and its breakdown", () =>
		clocked(
			Effect.gen(function* () {
				const play = yield* Play.make(AnalyticsNative, RouterStack.props(AnalyticsRoute))
				yield* play.fire(role("button", { name: /^Search, .*Show only Search$/u }), "press", press)
				yield* play.expect(Locator.text("Source: Search")).toExist()
				yield* play.fire(role("button", { name: /^Events/u }), "press", press)
				yield* play.expect(role("heading", { name: "Events" })).toExist()
				yield* play.fire(Locator.testId("events-search"), "input", { value: "nothing like this" })
				yield* play.expect(Locator.text("No events match")).toExist()
				yield* play.fire(Locator.testId("events-search"), "input", { value: "signed" })
				yield* play.fire(Locator.testId("event-row-signed_up"), "press", press)
				yield* play.expect(role("heading", { name: "signed_up" })).toExist()
				yield* play.fire(role("radio", { name: "Device" }), "press", press)
				yield* play.fire(role("button", { name: /^Mobile, /u }), "press", press)
				yield* play.expect(Locator.text("Device: Mobile")).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.expect(role("heading", { name: "Events" })).toExist()
			}),
			{ routes: AnalyticsRoute },
		))

	it("names a person or an event in the bar once their own heading scrolls under it", () =>
		clocked(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate(`/users/${someone.id}`)
				const play = yield* Play.make(AnalyticsNative, RouterStack.props(AnalyticsRoute))
				yield* play.expect(role("heading", { name: someone.name })).toExist()
				expect(headedBar(play.root)?.title).toBe(someone.name)
				expect(headedBar(play.root)?.past).toBeGreaterThan(30)
				yield* (yield* Router.Router).navigate("/events/signed_up")
				yield* play.expect(role("heading", { name: "signed_up" })).toExist()
				expect(headedBar(play.root)?.title).toBe("signed_up")
			}),
			{ routes: AnalyticsRoute },
		))

	it("draws only the people in view", () =>
		clocked(
			Effect.gen(function* () {
				const play = yield* Play.make(AnalyticsNative, RouterStack.props(AnalyticsRoute))
				yield* play.fire(role("button", { name: /^Users/u }), "press", press)
				yield* play.expect(Locator.text("1,284 people")).toExist()
				// a page holds 25, and more come to a hundred
				const rows = Locator.make("people", (root) => Locator.elements(root).filter((n) => String(n.props?.["testID"] ?? "").startsWith("user-row-")))
				const drawn = Locator.all(play.root.container, rows).length
				expect(drawn).toBeGreaterThan(0)
				expect(drawn).toBeLessThan(25)
			}),
			{ routes: AnalyticsRoute },
		))

	it("finds a person and opens them", () =>
		clocked(
			Effect.gen(function* () {
				const play = yield* Play.make(AnalyticsNative, RouterStack.props(AnalyticsRoute))
				yield* play.fire(role("button", { name: /^Users/u }), "press", press)
				yield* play.expect(role("heading", { name: "Users" })).toExist()
				yield* play.fire(Locator.testId("users-search"), "input", { value: "zzzz" })
				yield* wait(250)
				yield* play.expect(Locator.text("No one matches")).toExist()
				yield* play.fire(Locator.testId("users-search"), "input", { value: someone.name })
				yield* wait(250)
				yield* play.fire(Locator.testId(`user-row-${someone.id}`), "press", press)
				yield* play.expect(role("heading", { name: someone.name })).toExist()
				yield* play.expect(Locator.text(someone.email)).toExist()
				yield* play.expect(Locator.text("Sessions a day")).toExist()
			}),
			{ routes: AnalyticsRoute },
		))

	it("sorts the people by revenue", () =>
		clocked(
			Effect.gen(function* () {
				const play = yield* Play.make(AnalyticsNative, RouterStack.props(AnalyticsRoute))
				yield* play.fire(role("button", { name: /^Users/u }), "press", press)
				yield* play.fire(Locator.testId("users-sort-revenue"), "press", press)
				yield* wait(250)
				const rows = Locator.make("people", (root) => Locator.elements(root).filter((n) => String(n.props?.["testID"] ?? "").startsWith("user-row-")))
				expect(Locator.all(play.root.container, rows)[0]?.props?.["testID"]).toBe(`user-row-${topSpender.id}`)
			}),
			{ routes: AnalyticsRoute },
		))
})

describe("analytics settings on a phone", () => {
	it("makes a key it shows once, revokes one after the alert, and cancels the plan", () =>
		run(
			Effect.gen(function* () {
				const device = yield* TestDevice.TestDevice
				const play = yield* Play.make(AnalyticsNative, RouterStack.props(AnalyticsRoute))
				yield* (yield* Router.Router).navigate("/settings/keys")
				yield* play.fire(Locator.testId("new-key"), "press", press)
				yield* play.fire(Locator.testId("create-key"), "press", press)
				yield* play.expect(Locator.text("Name the key, so you know what uses it.")).toExist()
				yield* play.fire(Locator.testId("new-key-name"), "input", { value: "Staging" })
				yield* play.fire(role("button", { name: "1 year" }), "press", press)
				yield* play.fire(Locator.testId("create-key"), "press", press)
				yield* play.expect(Locator.text("Staging is ready")).toExist()
				yield* play.expect(Locator.testId("new-key-value")).toExist()
				yield* play.fire(role("button", { name: "Done" }), "press", press)
				yield* play.expect(Locator.testId("new-key-value")).toBeAbsent()
				yield* play.expect(Locator.text("Staging")).toExist()

				// Keep leaves the key; Revoke takes it
				yield* play.fire(Locator.testId("revoke-key-k3"), "press", press)
				device.answerAlert("Keep")
				yield* play.expect(Locator.text("Old reporting script")).toExist()
				yield* play.fire(Locator.testId("revoke-key-k3"), "press", press)
				device.answerAlert("Revoke")
				yield* play.expect(Locator.text("Key revoked")).toExist()
				yield* play.expect(Locator.text("Old reporting script")).toBeAbsent()

				yield* play.fire(role("radio", { name: "Billing" }), "press", press)
				yield* play.fire(Locator.testId("cancel-plan"), "press", press)
				yield* play.fire(Locator.testId("confirm-cancel"), "press", press)
				yield* play.expect(Locator.testId("keep-plan")).toExist()
				yield* play.fire(Locator.testId("keep-plan"), "press", press)
				yield* play.expect(Locator.testId("cancel-plan")).toExist()
			}),
			{ routes: AnalyticsRoute },
		))
})

describe("whiteboard on a phone", () => {
	it("says when the boards can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(WhiteboardNative, RouterStack.props(BoardRoute))
				for (const path of ["/"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: BoardRoute },
		))

	const retro = seedBoards[0]!
	const sticky = retro.shapes.find((s) => s.kind === "sticky" && s.text !== undefined)!

	it("lists the team's boards in folders with a trash, makes one and copies one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(WhiteboardNative, RouterStack.props(BoardRoute))
				yield* play.expect(role("button", { name: /^Sprint 14 retro, Edited/u })).toExist()
				// someone else's board the link lets you only view says so, and has no rename
				yield* play.expect(role("button", { name: /^Checkout flow, Edited .* · Can view$/u })).toExist()
				yield* play.fire(role("button", { name: "Actions for Checkout flow" }), "press", press)
				yield* play.expect(role("menuitem", { name: "Rename" })).toBeAbsent()
				yield* play.fire(role("menuitem", { name: "Duplicate" }), "press", press)
				yield* play.expect(Locator.text("Checkout flow copy")).toExist()
				// the trash keeps what was thrown away
				yield* play.expect(Locator.testId("file-offsite")).toBeAbsent()
				yield* play.fire(Locator.testId("place-@trash"), "press", press)
				yield* play.expect(Locator.testId("file-offsite")).toExist()
				yield* play.fire(Locator.testId("place-all"), "press", press)
				yield* play.fire(role("button", { name: "New board" }), "press", press)
				yield* play.expect(role("heading", { name: "Untitled board" })).toExist()
			}),
			{ routes: BoardRoute },
		))

	it("renames, copies and trashes a board from a long press in the drawer, as its role allows", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(WhiteboardNative, RouterStack.props(BoardRoute))
				yield* play.expect(role("button", { name: /^Sprint 14 retro, Edited/u })).toExist()
				const drawer = () => play.fire(role("button", { name: "Show navigation" }), "press", press)
				// a board the person may only view offers no rename or trash
				yield* drawer()
				yield* play.fire(role("link", { name: "Checkout flow" }), "longPress", press)
				yield* play.expect(role("menuitem", { name: "Duplicate" })).toExist()
				yield* play.expect(role("menuitem", { name: "Rename" })).toBeAbsent()
				yield* play.fire(role("menuitem", { name: "Duplicate" }), "press", press)
				yield* play.expect(role("link", { name: "Checkout flow copy" })).toExist()
				yield* play.fire(role("link", { name: "Sprint 14 retro" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Rename" }), "press", press)
				yield* play.fire(Locator.testId("board-name"), "input", { value: "Retro" })
				yield* play.fire(Locator.testId("board-name-save"), "press", press)
				yield* play.expect(role("button", { name: /^Retro, Edited/u })).toExist()
				yield* drawer()
				yield* play.fire(role("link", { name: "Retro" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Move to trash" }), "press", press)
				yield* play.expect(role("button", { name: /^Retro, Edited/u })).toBeAbsent()
			}),
			{ routes: BoardRoute },
		))

	it("opens a board, selects a note, inspects it and comments on it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(WhiteboardNative, RouterStack.props(BoardRoute))
				yield* canvasAtTop
				yield* play.fire(Locator.testId(`file-${retro.id}`), "press", press)
				yield* play.expect(role("heading", { name: retro.name })).toExist()
				// the board fits the canvas once it knows its size
				const canvas = Locator.testId("canvas")
				yield* play.fire(canvas, "layout", { layout: { x: 0, y: 0, width: 390, height: 640 } })
				yield* play.expect(Locator.testId(`shape-${sticky.id}`)).toExist()
				// its middle: a vote dot sits near its top
				const at = onScreen(play, sticky.x + sticky.w / 2, sticky.y + sticky.h / 2)
				yield* play.fire(canvas, "panStart", touch(at, 0))
				yield* play.fire(canvas, "panEnd", touch(at, 0))

				yield* play.fire(role("button", { name: "Inspect" }), "press", press)
				yield* play.expect(Locator.text("Sticky", { exact: false })).toExist()
				yield* play.expect(Locator.text(sticky.text!)).toExist()
				yield* play.fire(role("button", { name: "Close" }), "press", press)

				yield* play.fire(role("button", { name: /^Comments/u }), "press", press)
				yield* play.expect(Locator.text("No comments on this shape yet.")).toExist()
				yield* play.fire(Locator.testId("block-comment-box-:new.0-0"), "input", { value: "Let's keep this one." })
				yield* play.fire(Locator.testId("post-:new"), "press", press)
				yield* play.expect(Locator.text("Let's keep this one.")).toExist()
			}),
			{ routes: BoardRoute },
		))

	it("draws a note with the tool, moves it, and undoes the move", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(WhiteboardNative, RouterStack.props(BoardRoute))
				yield* canvasAtTop
				yield* play.fire(Locator.testId(`file-${retro.id}`), "press", press)
				const canvas = Locator.testId("canvas")
				yield* play.fire(canvas, "layout", { layout: { x: 0, y: 0, width: 390, height: 640 } })
				const before = Locator.testId("canvas-world").all(play.root.container)[0]!.props?.["transform"]
				yield* play.fire(role("button", { name: "Zoom in" }), "press", press)
				expect(Locator.testId("canvas-world").all(play.root.container)[0]!.props?.["transform"]).not.toEqual(before)
				yield* play.fire(role("button", { name: "Sticky note" }), "press", press)
				// a tap on empty board puts a note there and starts its text
				const spot = { x: 30, y: 600 }
				yield* play.fire(canvas, "panStart", touch(spot, 0))
				yield* play.fire(canvas, "panEnd", touch(spot, 0))
				yield* play.expect(Locator.testId("canvas-draft")).toExist()
				yield* play.fire(Locator.testId("canvas-draft"), "input", { value: "Ship on Friday" })
				yield* play.fire(Locator.testId("canvas-draft"), "blur", {})
				yield* play.expect(Locator.text("Ship on Friday")).toExist()
				// the note moves with a drag, and Undo puts it back
				const left = () => {
					const views = Locator.elements(play.root.container).filter((n) => typeof n.props?.["testID"] === "string" && (n.props["testID"] as string).startsWith("shape-") && Locator.textOf(n) === "Ship on Friday")
					return views[0]!.props?.["left"] as number
				}
				const x0 = left()
				yield* play.fire(canvas, "panStart", touch({ x: spot.x + 20, y: spot.y + 20 }, 0))
				yield* play.fire(canvas, "pan", touch({ x: spot.x + 20, y: spot.y + 20 }, -10))
				yield* play.fire(canvas, "panEnd", touch({ x: spot.x + 20, y: spot.y + 20 }, -10))
				expect(left()).toBeLessThan(x0)
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				expect(left()).toBeCloseTo(x0)
			}),
			{ routes: BoardRoute },
		))
})

// ---- Workflow builder ---------------------------------------------------------------------------------

/** The sample workspace's first failed run that waits for someone, and its workflow. */
const failed = await Effect.gen(function* () {
	const workflows = yield* Workflows
	return (yield* workflows.history).find((e) => needsLook(e.run))!
}).pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(fast))), Effect.runPromise)

describe("automation builder on a phone", () => {
	it("says when the workflows or the run history can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				for (const path of ["/", "/history"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: WorkflowRoute },
		))

	it("marks the Approvals tab with a tray its count can sit on, not a check the count hides", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				const tab = role("button", { name: /^Approvals/u })
				yield* play.expect(tab).toExist()
				const drawn = play.root.get(Locator.tag("svgPath").pipe(Locator.inside(tab)))
				expect(drawn.props?.d).toBe(iconPaths.inbox)
			}),
			{ routes: WorkflowRoute },
		))

	it("opens a workflow, turns it off, runs a test and reads its steps", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* play.expect(role("heading", { name: "Workflows" })).toExist()
				yield* play.fire(Locator.testId("workflow-row-pipeline-digest"), "press", press)
				yield* play.expect(role("heading", { name: "Weekly pipeline digest" })).toExist()
				yield* play.expect(Locator.testId("step-weekly")).toExist()
				yield* play.fire(role("switch", { name: "Active" }), "change", { checked: false })
				yield* play.expect(Locator.text("Workflow off")).toExist()
				yield* play.fire(Locator.testId("run-test"), "press", press)
				yield* play.expect(Locator.testId("run-step-weekly")).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.expect(role("heading", { name: "Weekly pipeline digest" })).toExist()
			}),
			{ routes: WorkflowRoute },
		))

	it("names an open workflow once, in the bar", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* play.fire(Locator.testId("workflow-row-pipeline-digest"), "press", press)
				yield* play.expect(role("heading", { name: "Weekly pipeline digest" })).toExist()
				expect(play.root.all(role("heading", { name: "Weekly pipeline digest" }))).toHaveLength(1)
			}),
			{ routes: WorkflowRoute },
		))

	it("makes a workflow from the bar, named in a sheet, and opens it with a trigger to set up", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* play.fire(Locator.testId("new-workflow"), "press", press)
				yield* play.fire(Locator.testId("new-workflow-create"), "press", press)
				yield* play.expect(Locator.text("Give the workflow a name.")).toExist()
				yield* play.fire(Locator.testId("new-workflow-title"), "input", { value: "Welcome new customers" })
				yield* play.fire(Locator.testId("new-workflow-create"), "press", press)
				yield* play.expect(role("heading", { name: "Welcome new customers" })).toExist()
				yield* play.expect(Locator.testId("new-workflow-title")).toBeAbsent()
				yield* play.expect(Locator.testId("bar-publish")).toExist()
			}),
			{ routes: WorkflowRoute },
		))

	it("shows an approval's amount as money", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* (yield* Router.Router).navigate("/approvals")
				yield* play.expect(Locator.text("Morrow Labs, 60 seats", { exact: false })).toExist()
				// the Amount field's own line, apart from the request's title that also names it
				const lines = play.root.all(Locator.tag("text")).map((n) => Locator.textOf(n))
				expect(lines).toContain("$7,200")
				expect(lines).not.toContain("7,200")
				// the cards start at the screen's gutter, in line with the large title
				const heading = play.root.get(Locator.text("Asking for your yes"))
				const cards = Locator.elements(play.root.container).find((n) => n.children?.some((c) => Locator.elements(c).some((d) => d.tag === "text" && Locator.textOf(d) === "Morrow Labs, 60 seats")) && styleOf(n).paddingHorizontal !== undefined)!
				expect(styleOf(cards).paddingHorizontal).toBe(styleOf(heading).paddingHorizontal)
			}),
			{ routes: WorkflowRoute },
		))

	it("finds a template, makes a draft from it, and opens the draft", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* (yield* Router.Router).navigate("/templates")
				yield* play.expect(Locator.testId("template-dunning")).toExist()
				yield* play.fire(role("button", { name: "Finance" }), "press", press)
				yield* play.expect(Locator.testId("template-route-leads")).toBeAbsent()
				yield* play.fire(Locator.testId("use-dunning"), "press", press)
				yield* play.expect(role("heading", { name: "Follow up on failed payments" })).toExist()
				yield* play.expect(Locator.testId("bar-publish")).toExist()
			}),
			{ routes: WorkflowRoute },
		))

	it("reconnects an expired account from the connections screen", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* (yield* Router.Router).navigate("/connections")
				const warning = "1 account needs signing in again. Steps that use it fail until you reconnect."
				yield* play.expect(Locator.text(warning)).toExist()
				yield* play.fire(role("button", { name: "Reconnect" }), "press", press)
				yield* play.expect(Locator.text(warning)).toBeAbsent()
			}),
			{ routes: WorkflowRoute },
		))

	it("a draft lists the steps that aren't ready when published, and a step is set up and tested from the phone", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* play.fire(Locator.testId("workflow-row-lead-intake"), "press", press)
				yield* play.expect(role("switch", { name: "Active" })).toBeAbsent()
				yield* play.fire(Locator.testId("bar-publish"), "press", press)
				yield* play.expect(Locator.testId("publish-problems")).toExist()
				yield* play.fire(Locator.testId("step-has-email"), "press", press)
				yield* play.expect(Locator.testId("step-panel-has-email")).toExist()
				yield* play.expect(Locator.text("Passes when Email exists.")).toExist()
				yield* play.fire(Locator.testId("step-continue"), "press", press)
				yield* play.fire(Locator.testId("step-test"), "press", press)
				yield* play.expect(Locator.testId("step-continue")).toExist()
			}),
			{ routes: WorkflowRoute },
		))

	it("sets a step up at the screen's margin, as the workflow above it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* play.fire(Locator.testId("workflow-row-lead-intake"), "press", press)
				yield* play.fire(Locator.testId("step-has-email"), "press", press)
				yield* play.expect(Locator.testId("step-panel-has-email")).toExist()
				const panel = Locator.elements(play.root.container).find((n) => n.children?.some((c) => c.props?.["testID"] === "step-panel-has-email") === true)
				expect(styleOf(panel!)["paddingHorizontal"]).toBe(16)
			}),
			{ routes: WorkflowRoute },
		))

	it("opens a path from the steps and sets its rules from the phone", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* play.fire(Locator.testId("workflow-row-lead-intake"), "press", press)
				yield* play.fire(Locator.testId("path-big"), "press", press)
				yield* play.expect(Locator.testId("step-panel-big")).toExist()
				yield* play.expect(Locator.text("Passes when Company size is more than 200.")).toExist()
				yield* play.fire(Locator.testId("step-rule-value-conditions-0"), "input", { value: "500" })
				yield* play.expect(Locator.text("Passes when Company size is more than 500.")).toExist()
				yield* play.fire(Locator.testId("step-rule-group-conditions"), "press", press)
				yield* play.expect(Locator.testId("step-rule-value-conditions-1")).toExist()
			}),
			{ routes: WorkflowRoute },
		))

	it("adds a step and a path, copies, turns off, moves and deletes steps from the phone", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* play.fire(Locator.testId("workflow-row-lead-intake"), "press", press)
				yield* play.fire(Locator.testId("more-has-email"), "press", press)
				// its actions sit in one inset group, a hairline between each two, and Delete in red on its own
				const hairlines = Locator.make("a group's hairlines", (root) => Locator.elements(root).filter((n) => n.props?.importantForAccessibility === "no-hide-descendants" && styleOf(n).marginStart !== undefined && styleOf(n).position !== "absolute"))
				expect(Locator.all(play.root.container, hairlines).length).toBeGreaterThan(0)
				yield* play.expect(role("button", { name: "Delete step" })).toExist()
				yield* play.fire(Locator.testId("action-duplicate"), "press", press)
				yield* play.expect(Locator.testId("step-has-email-copy-1")).toExist()
				yield* play.fire(Locator.testId("more-has-email-copy-1"), "press", press)
				yield* play.fire(Locator.testId("action-off"), "press", press)
				yield* play.expect(role("button", { name: /^Step 3\. .*\. Filter · Off/u })).toExist()
				yield* play.fire(Locator.testId("more-has-email-copy-1"), "press", press)
				yield* play.fire(Locator.testId("action-up"), "press", press)
				yield* play.expect(role("button", { name: /^Step 2\. .*\. Filter · Off/u })).toExist()
				yield* play.fire(Locator.testId("more-notify"), "press", press)
				yield* play.fire(Locator.testId("action-delete"), "press", press)
				yield* play.fire(Locator.testId("action-confirm-delete"), "press", press)
				yield* play.expect(Locator.testId("step-notify")).toBeAbsent()
				yield* play.fire(Locator.testId("add-path-size"), "press", press)
				yield* play.expect(Locator.testId("step-panel-path-1")).toExist()
			}),
			{ routes: WorkflowRoute },
		))

	it("drags a step to another place in its sequence", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* play.fire(Locator.testId("workflow-row-lead-intake"), "press", press)
				const lines = [["form", 0], ["has-email", 60], ["size", 120]] as const
				for (const [id, y] of lines) yield* play.fire(Locator.testId(`line-${id}`), "layout", { layout: { x: 0, y, width: 390, height: 60 } })
				yield* play.fire(Locator.testId("step-has-email"), "longPress", press)
				const gesture = { x0: 0, y0: 0, moveX: 0, moveY: 70, dx: 0, dy: 70, vx: 0, vy: 0, numberActiveTouches: 1 }
				yield* play.fire(Locator.testId("line-has-email"), "pan", gesture)
				yield* play.fire(Locator.testId("line-has-email"), "panEnd", gesture)
				yield* play.expect(role("button", { name: /^Step 3\. Only continue if/u })).toExist()
			}),
			{ routes: WorkflowRoute },
		))

	it("adds a step at the end and opens its setup", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* play.fire(Locator.testId("workflow-row-lead-intake"), "press", press)
				yield* play.fire(Locator.testId("add-root"), "press", press)
				yield* play.expect(Locator.testId("step-panel-step-1")).toExist()
			}),
			{ routes: WorkflowRoute },
		))

	it("duplicates a workflow into a draft and opens it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* play.fire(Locator.testId("workflow-row-pipeline-digest"), "press", press)
				yield* play.fire(Locator.testId("duplicate"), "press", press)
				yield* play.expect(Locator.text("Weekly pipeline digest copy")).toExist()
			}),
			{ routes: WorkflowRoute },
		))

	it("lists a workflow's versions and edits from one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* play.fire(Locator.testId("workflow-row-pipeline-digest"), "press", press)
				yield* play.fire(Locator.testId("versions"), "press", press)
				yield* play.expect(Locator.testId("version-1")).toExist()
				// each version says what it changed from the one before
				yield* play.expect(Locator.text("Added 3. Wait 5 minutes")).toExist()
				yield* play.fire(Locator.testId("restore-1"), "press", press)
				yield* play.expect(Locator.text("The draft now matches version 1")).toExist()
			}),
			{ routes: WorkflowRoute },
		))

	it("finds a failed run in the history and replays it", () =>
		run(
			Effect.gen(function* () {
				expect(failed).toBeDefined()
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* play.fire(role("button", { name: /^Run history/u }), "press", press)
				yield* play.expect(role("heading", { name: "Run history" })).toExist()
				yield* play.fire(role("radio", { name: /^Failed/u }), "press", press)
				yield* play.fire(Locator.testId(`run-row-${failed.run.id}`), "press", press)
				// the run heads itself with its workflow's name, which the bar takes once it scrolls under
				yield* play.expect(role("heading", { name: failed.run.title })).toExist()
				expect(headedBar(play.root)?.title).toBe(failed.run.title)
				// Replay is the bar's button
				yield* play.fire(Locator.testId("bar-replay"), "press", press)
				// the replay takes the run's place, so Back leads to the failed runs, where it no longer waits
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.expect(role("heading", { name: "Failed runs" })).toExist()
				yield* play.expect(Locator.testId(`run-row-${failed.run.id}`)).toBeAbsent()
			}),
			{ routes: WorkflowRoute },
		))
})

/** Failed runs the assistant can look at: one on a watched workflow, one on a workflow that isn't. */
const looked = await Effect.gen(function* () {
	const history = yield* (yield* Workflows).history
	const on = (workflow: string) => history.find((e) => e.workflow === workflow && needsLook(e.run))!.run.id
	return { sheet: on("event-signups"), payment: on("failed-payment") }
}).pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(fast))), Effect.runPromise)

describe("the assistant's fixes on a phone", () => {
	it("explains a failed run and changes the draft when its fix is accepted", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* (yield* Router.Router).navigate(`/workflows/event-signups/runs/${looked.sheet}`)
				yield* play.expect(role("heading", { name: "Choose “Event sign-ups (archive)” as the sheet in step 2" })).toExist()
				yield* play.fire(role("button", { name: "Change the draft" }), "press", press)
				yield* play.expect(Locator.text("Accepted")).toExist()
				yield* play.expect(role("button", { name: "Change the draft" })).toBeAbsent()
			}),
			{ routes: WorkflowRoute },
		))

	it("offers to watch an unwatched workflow, then proposes a replay for its failure", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* (yield* Router.Router).navigate(`/workflows/failed-payment/runs/${looked.payment}`)
				yield* play.fire(Locator.testId("watch"), "press", press)
				yield* play.expect(role("heading", { name: "Replay the run" })).toExist()
				yield* play.expect(Locator.testId("watch")).toBeAbsent()
			}),
			{ routes: WorkflowRoute },
		))
})

describe("folder access on a phone", () => {
	it("shows a workflow in a folder you can only look at without its controls", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* (yield* Router.Router).navigate("/workflows/urgent-tickets")
				yield* play.expect(Locator.testId("view-only")).toExist()
				yield* play.expect(Locator.testId("bar-publish")).toBeAbsent()
				// the run policy reads as set but unavailable, not as choices that ignore a tap
				const unavailable = (name: string) =>
					Locator.make(`unavailable ${name}`, (root) =>
						Locator.elements(root).filter((n) => n.props?.["accessibilityLabel"] === name && (n.props?.["accessibilityState"] as { disabled?: boolean } | undefined)?.disabled === true))
				yield* play.expect(unavailable("Don’t retry")).toExist()
				yield* play.expect(unavailable("Never")).toExist()
			}),
			{ routes: WorkflowRoute },
		))

	it("shares a folder you own", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* (yield* Router.Router).navigate("/?folder=sales")
				yield* play.fire(Locator.testId("folder-sharing"), "press", press)
				yield* play.expect(Locator.text("Everyone can edit", { exact: false })).toExist()
			}),
			{ routes: WorkflowRoute },
		))
})

describe("the workspace on a phone", () => {
	it("pauses every workflow with a reason, resumes them, and logs both", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				const router = yield* Router.Router
				yield* router.navigate("/triggers")
				yield* play.fire(Locator.testId("pause-reason"), "input", { value: "Billing is down" })
				yield* play.fire(role("button", { name: "Pause every workflow" }), "press", press)
				yield* play.expect(Locator.testId("paused")).toExist()
				yield* play.expect(Locator.text("Billing is down")).toExist()
				yield* play.fire(role("button", { name: "Resume every workflow" }), "press", press)
				yield* play.expect(Locator.testId("paused")).toBeAbsent()
				yield* router.navigate("/audit")
				yield* play.expect(Locator.text("Paused every workflow")).toExist()
			}),
			{ routes: WorkflowRoute },
		))

	it("loads older audit entries a page at a time", () => {
		launchWithFixture("huge")
		return run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* (yield* Router.Router).navigate("/audit")
				yield* play.expect(Locator.text("Showing 50 of 5,0", { exact: false })).toExist()
				yield* play.fire(role("button", { name: "Load older entries" }), "press", press)
				yield* play.expect(Locator.text("Showing 100 of 5,0", { exact: false })).toExist()
			}),
			{ routes: WorkflowRoute },
		).finally(() => launchWithFixture(null))
	})
})

describe("run history on a phone", () => {
	it("finds runs by what their trigger received, and shows the last 30 days", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* (yield* Router.Router).navigate("/history")
				yield* play.fire(Locator.testId("run-search"), "input", { value: "zzz nothing" })
				yield* play.expect(Locator.text("No runs match")).toExist()
				yield* play.fire(Locator.testId("run-search"), "input", { value: "halcyon" })
				yield* play.expect(Locator.text("No runs match")).toBeAbsent()
				yield* play.fire(role("radio", { name: "Usage" }), "press", press)
				yield* play.expect(Locator.testId("usage")).toExist()
				yield* play.expect(role("button", { name: "Share runs by day as CSV" })).toExist()
			}),
			{ routes: WorkflowRoute },
		))

	it("finds one workflow's runs too, where thousands can pile up", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AutomationBuilderNative, RouterStack.props(WorkflowRoute))
				yield* (yield* Router.Router).navigate("/workflows/event-signups/runs")
				yield* play.fire(Locator.testId("run-search"), "input", { value: "zzz nothing" })
				yield* play.expect(Locator.text("No runs match")).toExist()
				yield* play.fire(Locator.testId("run-search"), "input", { value: "" })
				yield* play.expect(Locator.text("No runs match")).toBeAbsent()
				// the outcome chips: Failed keeps only failed runs
				const rows = Locator.make("run rows", (root) => Locator.elements(root).filter((n) => String(n.props?.testID ?? "").startsWith("run-row-")))
				const before = Locator.all(play.root.container, rows).length
				yield* play.fire(role("button", { name: /^Failed \d/u }), "press", press)
				const after = Locator.all(play.root.container, rows).length
				expect(after).toBeGreaterThan(0)
				expect(after).toBeLessThan(before)
			}),
			{ routes: WorkflowRoute },
		))
})

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")

/** The sample company as the overview first reads it: its largest account and a day mid-period. */
const sample = await Effect.gen(function* () {
	const dashboard = yield* Dashboard
	const today = localDate(sampleNow)
	const overview = yield* dashboard.overview({ start: addDays(today, -29), end: today })
	const customers = yield* dashboard.customers
	return { largest: [...customers].sort((a, b) => b.mrr - a.mrr)[0]!, day: overview.days[10]!, customers }
}).pipe(Effect.provide(Dashboard.sample.pipe(Layer.provide(fast))), Effect.runPromise)

describe("saas dashboard on a phone", () => {
	it("reads a day on the revenue chart, opens the largest account, names it in the bar on scroll, and comes back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DashboardNative, RouterStack.props(DashboardRoute))
				const day = role("button", { name: new RegExp(`^[^:]+: This period ${escape(money(sample.day.mrr))},`, "u") })
				yield* play.expect(day).toExist()
				yield* play.expect(Locator.text(money(sample.day.mrr))).toBeAbsent()
				yield* play.fire(day, "press", press)
				yield* play.expect(Locator.text(money(sample.day.mrr))).toExist()
				yield* play.fire(Locator.testId(`largest-${sample.largest.id}`), "press", press)
				yield* play.expect(role("heading", { name: sample.largest.name })).toExist()
				yield* play.expect(role("heading", { name: "Billing" })).toExist()
				// the account heads its page; the bar names it once that name scrolls under
				expect(headedBar(play.root)?.title).toBe(sample.largest.name)
				expect(headedBar(play.root)?.past).toBeGreaterThan(30)
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.expect(Locator.testId(`largest-${sample.largest.id}`)).toExist()
			}),
			{ routes: DashboardRoute },
		))

	it("pulls the overview down to fetch every number again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DashboardNative, RouterStack.props(DashboardRoute))
				const pull = Locator.testId("pull-to-refresh")
				const spinning = Locator.make("a spinning refresh", (root) => Locator.elements(root).filter((n) => n.props?.["testID"] === "pull-to-refresh" && n.props?.["value"] === true))
				yield* play.expect(Locator.testId(`largest-${sample.largest.id}`)).toExist()
				yield* play.fire(pull, "refresh", {})
				// the samples answer at once here, so the spinner is gone by the next look
				yield* Effect.sleep("50 millis")
				yield* play.expect(spinning).toBeAbsent()
				yield* play.expect(Locator.testId(`largest-${sample.largest.id}`)).toExist()
			}),
			{ routes: DashboardRoute },
		))

	it("picks the last 7 days, searches for an account, and marks a notification unread", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DashboardNative, RouterStack.props(DashboardRoute))
				const day = role("button", { name: new RegExp(`^[^:]+: This period ${escape(money(sample.day.mrr))},`, "u") })
				yield* play.expect(day).toExist()
				yield* play.fire(role("button", { name: /^Period, /u }), "press", press)
				yield* play.fire(role("button", { name: "Last 7 days" }), "press", press)
				// day 11 of the 30 isn't in the last 7
				yield* play.expect(day).toBeAbsent()

				yield* (yield* Router.Router).navigate("/search")
				yield* play.fire(Locator.testId("search-field"), "input", { value: "zzzz" })
				yield* play.expect(Locator.text("Nothing matches “zzzz”")).toExist()
				yield* play.fire(Locator.testId("search-field"), "input", { value: sample.largest.contact.email })
				yield* play.fire(Locator.testId(`hit-${sample.largest.id}`), "press", press)
				yield* play.expect(role("heading", { name: sample.largest.name })).toExist()

				yield* (yield* Router.Router).navigate("/notifications")
				const read = Locator.make("a read notice", (root) => Locator.elements(root).filter((n) => String(n.props?.["testID"] ?? "").startsWith("notice-") && !String(n.props?.["accessibilityLabel"] ?? "").startsWith("Unread.")).slice(0, 1))
				yield* play.fire(read, "longPress", press)
				yield* play.expect(Locator.text("Marked unread")).toExist()
			}),
			{ routes: DashboardRoute },
		))

	it("opens help one article at a time, without the keyboard's", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DashboardNative, RouterStack.props(DashboardRoute))
				yield* (yield* Router.Router).navigate("/docs")
				yield* play.expect(role("heading", { name: "Help" })).toExist()
				const health = role("button", { name: "How health is scored" })
				const failed = role("button", { name: "When a payment fails" })
				expect(Locator.all(play.root.container, health)[0]?.props?.["accessibilityState"]).toMatchObject({ expanded: true })
				yield* play.expect(Locator.text("Below 50, an account counts as at risk and shows on the Overview.")).toExist()
				yield* play.fire(failed, "press", press)
				yield* play.expect(Locator.text("After the last retry the account moves to past due, and its owner is notified.")).toExist()
				yield* play.expect(Locator.text("Below 50, an account counts as at risk and shows on the Overview.")).toBeAbsent()
				yield* play.expect(role("button", { name: "Working with tabs and panels" })).toBeAbsent()
				yield* play.fire(failed, "press", press)
				yield* play.expect(Locator.text("After the last retry the account moves to past due, and its owner is notified.")).toBeAbsent()
			}),
			{ routes: DashboardRoute },
		))

	it("says when the accounts can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DashboardNative, RouterStack.props(DashboardRoute))
				// the overview says so instead of keeping its placeholders, and trying again while still offline says so again
				yield* play.expect(Locator.text("Couldn't load this.")).toExist()
				yield* play.fire(role("button", { name: "Try again" }), "press", press)
				yield* play.expect(role("button", { name: "Try again" })).toExist()
				yield* play.fire(role("button", { name: /^Accounts/u }), "press", press)
				expect(Locator.all(play.root.container, Locator.text("Couldn't load this."))).toHaveLength(2)
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: DashboardRoute },
		))

	it("draws only the accounts in view", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DashboardNative, RouterStack.props(DashboardRoute))
				yield* play.fire(role("button", { name: /^Accounts/u }), "press", press)
				const rows = Locator.make("account rows", (root) => Locator.elements(root).filter((n) => String(n.props?.["testID"] ?? "").startsWith("customer-row-")))
				const drawn = Locator.all(play.root.container, rows).length
				expect(drawn).toBeGreaterThan(0)
				expect(drawn).toBeLessThan(sample.customers.length)
			}),
			{ routes: DashboardRoute },
		))

	it("finds an account by name and saves a note on it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DashboardNative, RouterStack.props(DashboardRoute))
				yield* play.fire(role("button", { name: /^Accounts/u }), "press", press)
				yield* play.fire(Locator.testId("customer-search"), "input", { value: sample.largest.name.slice(0, 5) })
				yield* play.fire(Locator.testId(`customer-row-${sample.largest.id}`), "press", press)
				yield* play.fire(role("button", { name: "Save note" }), "press", press)
				yield* play.expect(Locator.text("Write a note first.")).toExist()
				yield* play.fire(Locator.testId("note-field"), "input", { value: "Wants a usage review in January." })
				yield* play.fire(role("button", { name: "Save note" }), "press", press)
				yield* play.expect(Locator.text("Wants a usage review in January.")).toExist()
			}),
			{ routes: DashboardRoute },
		))

	it("saves the profile, turns a notice on, and resends an invitation", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DashboardNative, RouterStack.props(DashboardRoute))
				yield* (yield* Router.Router).navigate("/settings")
				yield* play.fire(Locator.testId("profile-title"), "input", { value: "Head of revenue" })
				yield* play.fire(role("button", { name: "Save changes" }), "press", press)
				yield* play.expect(Locator.text("Profile saved")).toExist()
				yield* play.fire(role("radio", { name: "Notifications" }), "press", press)
				yield* play.fire(Locator.testId("setting-signup:email"), "change", { checked: true })
				yield* play.fire(role("radio", { name: "Team" }), "press", press)
				yield* play.expect(Locator.text("Sent Nov 27 by Ada")).toExist()
				yield* play.fire(Locator.testId("resend-inv-1"), "press", press)
				yield* play.expect(Locator.text("Sent just now by Ada")).toExist()
				// what was saved shows when you come back
				yield* play.fire(role("radio", { name: "Notifications" }), "press", press)
				expect(Locator.all(play.root.container, Locator.testId("setting-signup:email"))[0]?.props.value).toBe(true)
				yield* play.fire(role("radio", { name: "Profile" }), "press", press)
				expect(Locator.all(play.root.container, Locator.testId("profile-title"))[0]?.props.value).toBe("Head of revenue")
			}),
			{ routes: DashboardRoute },
		))

	it("sets an account to cancel from billing, and keeps it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DashboardNative, RouterStack.props(DashboardRoute))
				yield* (yield* Router.Router).navigate("/billing")
				yield* play.fire(Locator.testId("cancel-plan"), "press", press)
				yield* play.fire(role("radio", { name: "It costs too much" }), "press", press)
				yield* play.fire(Locator.testId("confirm-cancel"), "press", press)
				yield* play.expect(Locator.text("Set to cancel at the period’s end")).toExist()
				yield* play.expect(Locator.testId("keep-plan")).toExist()
				yield* play.fire(Locator.testId("keep-plan"), "press", press)
				yield* play.expect(Locator.text("Plan kept")).toExist()
				yield* play.expect(Locator.testId("cancel-plan")).toExist()
			}),
			{ routes: DashboardRoute },
		))

	it("Mark all read clears the unread ones", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DashboardNative, RouterStack.props(DashboardRoute))
				yield* play.fire(role("button", { name: /^Notifications/u }), "press", press)
				const unread = role("button", { name: /^Unread\. /u })
				yield* play.expect(unread).toExist()
				yield* play.fire(role("button", { name: "Mark all read" }), "press", press)
				yield* play.expect(unread).toBeAbsent()
				// the feed is one list a screen reader can name, drawn as it scrolls
				yield* play.expect(Locator.make("feed", (root) => Locator.elements(root).filter((n) => n.tag === "scroll" && n.props?.["accessibilityLabel"] === "Notifications"))).toExist()
			}),
			{ routes: DashboardRoute },
		))
})
