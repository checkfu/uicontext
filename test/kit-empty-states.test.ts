import { Locator, Play } from "effect/ui/testing"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Activity as WebActivity } from "../src/Activity.ts"
import { FileList } from "../src/FileList.ts"
import { LogViewer } from "../src/LogViewer.ts"
import { SwipeList as WebSwipeList } from "../src/SwipeList.ts"
import { TraceView } from "../src/TraceView.ts"
import { TreeView as WebTreeView } from "../src/TreeView.ts"
import { WorkspaceList as WebWorkspaceList } from "../src/WorkspaceList.ts"
import { defaultWorkspaceDisplay } from "../src/WorkspaceList.core.ts"
import { Activity } from "../src/native/Activity.ts"
import { SwipeList } from "../src/native/SwipeList.ts"
import { TreeView } from "../src/native/TreeView.ts"
import { WorkspaceList } from "../src/native/WorkspaceList.ts"
import { ssr } from "./kit-harness.ts"
import { run } from "./hosts/native.ts"

// An empty region says so the one way: a title, then a line on what will show up, never one plain sentence.

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })
const lines = (html: string) => [...html.matchAll(/<p[^>]*>([^<]+)<\/p>/g)].map((m) => m[1])
const empty = [{ id: "web", name: "web", workspaces: [] }]

describe("kit empty states", () => {
	it("titles an empty log, trace, feed, tree, list and file list, with the hint under it", async () => {
		expect(lines(await ssr(LogViewer, { label: "Build log", lines: [] }))).toEqual(expect.arrayContaining(["Nothing logged yet", "Lines show here as they arrive."]))
		expect(lines(await ssr(TraceView, { label: "Run", spans: [] }))).toEqual(["Nothing traced yet", "Steps show here once a run starts."])
		expect(lines(await ssr(WebActivity, { label: "Activity", entries: [] }))).toEqual(["Nothing has happened here yet", "Changes and comments show here."])
		expect(lines(await ssr(WebTreeView, { label: "Files", nodes: [], expanded: [], selected: null }))).toEqual(["Nothing here yet"])
		expect(lines(await ssr(WebSwipeList, { label: "Inbox", items: [], empty: "Inbox zero" }))).toEqual(["Inbox zero"])
		const files = await ssr(page((h) => FileList(h, { label: "Files", files: [], empty: "Files the run makes show here." })), {})
		expect(lines(files)).toEqual(["No files yet", "Files the run makes show here."])
		expect(lines(await ssr(WebWorkspaceList, { label: "Workspaces", groups: empty, display: defaultWorkspaceDisplay }))).toContain("No workspaces yet")
	})

	it("titles the same empties on a phone", () =>
		run(Effect.gen(function* () {
			const feed = yield* Play.make(Activity, { label: "Activity", entries: [] })
			yield* feed.expect(Locator.text("Changes and comments show here.")).toExist()
			const tree = yield* Play.make(TreeView, { label: "Files", nodes: [], expanded: [], selected: null })
			yield* tree.expect(Locator.text("Nothing here yet")).toExist()
			const list = yield* Play.make(SwipeList, { label: "Inbox", items: [] })
			yield* list.expect(Locator.text("Nothing here")).toExist()
			const workspaces = yield* Play.make(WorkspaceList, { label: "Workspaces", groups: empty, display: defaultWorkspaceDisplay })
			yield* workspaces.expect(Locator.text("No workspaces yet")).toExist()
		})))
})
