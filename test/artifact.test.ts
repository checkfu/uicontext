import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
	ArtifactCard,
	ArtifactCardMessage,
	type ArtifactCardProps,
	ArtifactEvents,
	ArtifactStatus,
	ArtifactViewer,
	ArtifactViewerEvents,
	ArtifactViewerMessage,
	type ArtifactViewerProps,
} from "../src/Artifact.ts"
import { run, ssr } from "./kit-harness.ts"
import { agentPage } from "./agent-harness.ts"

const card: ArtifactCardProps = {
	id: "f1",
	kind: "deck",
	title: "Q3 board deck",
	detail: "12 slides",
	actions: [
		{ id: "share", label: "Share" },
		{ id: "delete", label: "Delete", consequential: true, tone: "danger" },
	],
}

const viewer: ArtifactViewerProps = {
	id: "f1",
	kind: "document",
	title: "Weekly metrics",
	versions: [
		{ id: "v1", label: "1" },
		{ id: "v2", label: "2" },
	],
	version: "v2",
	content: { _tag: "Markdown", text: "Revenue grew **12%**." },
	actions: [{ id: "edit", label: "Edit", tone: "accent" }],
}

describe("K-ARTIFACT", () => {
	it("opens in the app when it has no link, and runs only its own actions", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(ArtifactCard, card)
					s.send(ArtifactCardMessage.ClickedOpen()).emitted(ArtifactEvents.RequestedOpen({ id: "f1" }))
					s.send(ArtifactCardMessage.ToggledMenu({ open: true }))
					s.send(ArtifactCardMessage.ClickedAction({ action: "delete" })).emitted(
						ArtifactEvents.RequestedAction({ id: "f1", action: "delete" }),
					)
					expect(s.model.menuOpen).toBe(false)
					s.send(ArtifactCardMessage.ClickedAction({ action: "publish" }))
					const generating = yield* Story.make(ArtifactCard, { ...card, status: "generating" })
					generating.send(ArtifactCardMessage.ClickedOpen())
					const deleted = yield* Story.make(ArtifactCard, { ...card, status: "deleted" })
					deleted.send(ArtifactCardMessage.ClickedAction({ action: "share" }))
				}),
			),
		))

	it("server-renders a link title when it has a URL, and each status", async () => {
		const linked = await ssr(ArtifactCard, { ...card, href: "/files/f1", origin: { label: "From: Board prep", href: "/tasks/9" } })
		expect(linked).toMatch(/<a href="\/files\/f1"[^>]*>Q3 board deck<\/a>/u)
		expect(linked).toContain('aria-label="Actions for Q3 board deck"')
		expect(linked).toContain("From: Board prep")
		const unsafe = await ssr(ArtifactCard, { ...card, href: "javascript:alert(1)" })
		expect(unsafe).not.toContain("javascript:")
		const blocked = await ssr(ArtifactCard, { ...card, status: "blocked", layout: "tile", preview: { src: "/x.png", alt: "x" } })
		expect(blocked).toContain("Blocked by content rules")
		expect(blocked).not.toContain("/x.png")
		const generating = await ssr(ArtifactCard, { ...card, status: "generating", progress: 0.4 })
		expect(generating).toContain("<progress")
		const deleted = await ssr(ArtifactCard, { ...card, status: "deleted" })
		expect(deleted).not.toContain("Actions for")
	})

	it("shows the viewer's content, versions, a notice with choices, and pending edits", async () => {
		const html = await ssr(ArtifactViewer, {
			...viewer,
			notice: { tone: "warning", text: "Updated while you were editing.", actions: [{ id: "reload", label: "Reload" }] },
			pendingEdits: 2,
		})
		expect(html).toContain("<strong")
		expect(html).toContain('aria-label="Version"')
		expect(html).toContain("Updated while you were editing.")
		expect(html).toContain("2 unsaved edits")
		const frame = await ssr(ArtifactViewer, { ...viewer, content: { _tag: "Frame", src: "https://pages.example.com/p/1", title: "Report" } })
		expect(frame).toContain('sandbox="allow-scripts allow-popups allow-forms"')
		expect(frame).not.toContain("allow-same-origin")
		const gone = await ssr(ArtifactViewer, { ...viewer, status: "unavailable" })
		expect(gone).toContain("isn't available")
		expect(gone).not.toContain("Revenue")
	})

	it("asks for a version and for its notice's choices", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(ArtifactViewer, { ...viewer, notice: { tone: "info", text: "x", actions: [{ id: "reload", label: "Reload" }] } })
					s.send(ArtifactViewerMessage.PickedVersion({ version: "v1" })).emitted(ArtifactViewerEvents.RequestedPickVersion({ id: "f1", version: "v1" }))
					s.send(ArtifactViewerMessage.PickedVersion({ version: "v2" }))
					s.send(ArtifactViewerMessage.ClickedAction({ action: "reload" })).emitted(
						ArtifactViewerEvents.RequestedAction({ id: "f1", action: "reload" }),
					)
					s.send(ArtifactViewerMessage.ClickedAction({ action: "save" }))
				}),
			),
		))
})

const PageMessage = UiSchema.TaggedEnum({ Deleted: {} })
const Page = Html.component({ name: "Page", model: Schema.Struct({ status: ArtifactStatus }), message: PageMessage }).make({
	init: () => ({ status: "ready" as const }),
	update: { Deleted: ($) => $.evolve({ status: "deleted" }) },
	view: (h, model) =>
		h.div.children(
			ArtifactCard(h, {
				props: { ...card, status: model.status },
				onEmit: {
					RequestedOpen: () => undefined,
					RequestedAction: ({ action }) => (action === "delete" ? PageMessage.Deleted() : undefined),
				},
			}),
		),
})

describe("K-ARTIFACT's agent contract", () => {
	it("marks only consequential actions so, and deletes only the artifact it read", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(Page, {}, ["Artifact.*"])
				const snapshot = yield* page.snapshot()
				expect(snapshot.components[0]).toMatchObject({ id: "artifact:f1", state: { kind: "deck", title: "Q3 board deck", status: "ready" } })
				const share = yield* page.act({ id: "artifact:f1", action: "ClickedAction", input: { action: "share" } })
				expect(share.results[0].error).toBeUndefined()
				const unnamed = yield* page.act({ id: "artifact:f1", action: "ClickedAction", input: { action: "delete" } })
				expect(unnamed.results[0].error).toBeDefined()
				const deleted = yield* page.act({
					id: "artifact:f1",
					action: "ClickedAction",
					input: { action: "delete" },
					target: { id: "f1", title: "Q3 board deck", status: "ready" },
				})
				expect(deleted.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect((yield* page.snapshot()).components[0].state.status).toBe("deleted")
			}),
		))
})
