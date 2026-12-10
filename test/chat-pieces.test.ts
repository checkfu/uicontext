import { Html } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { EffortPicker, EffortPickerEvents } from "../src/chat/ComposerControls.ts"
import { fileKind, ProjectKnowledge, ProjectKnowledgeEvents } from "../src/chat/ProjectKnowledge.ts"
import { ArtifactPanel, ArtifactPanelEvents, ArtifactPanelMessage, type ArtifactPanelProps, artifactFilename, codeRuns, downloadHref, previewOf } from "../src/Artifact.ts"
import { ConversationView, ConversationViewEvents, ConversationViewMessage, type ConversationViewProps } from "../src/Conversation.ts"
import { callLabel, callSummary, type ToolCall, ToolCalls } from "../src/ToolCall.ts"
import { ssr } from "./kit-harness.ts"

// The pieces an AI chat is built from: tool-call rows, the artifact panel, sources and artifacts in a
// reply, the composer's effort, and a project's knowledge.

const sources = [1, 2, 3].map((n) => ({ id: `s${n}`, label: String(n), title: `Source ${n}`, href: `https://site${n}.example/`, source: `site${n}.example` }))

const ToolCallsHost = Html.component({ name: "ToolCallsHost", props: Schema.Struct({ running: Schema.Boolean }), model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: {},
	view: (h) => ToolCalls(h, {
		key: "t",
		calls: [
			{ id: "a", title: "Searched the web", status: "succeeded", tool: "web", sources },
			{ id: "b", title: "Read 3 pages", active: "Reading 3 pages", status: h.props.running ? "running" : "succeeded", tool: "read", sources },
		],
	}),
})

describe("K-TOOL-CALL", () => {
	it("reads in the past tense when done, in the present while running, with what it found", () => {
		const call: ToolCall = { id: "a", title: "Searched the web", active: "Searching the web", status: "running" }
		expect(callLabel(call)).toBe("Searching the web")
		expect(callLabel({ ...call, status: "succeeded" })).toBe("Searched the web")
		expect(callSummary({ sources })).toBe("3 sources")
		expect(callSummary({ summary: "4 results", sources })).toBe("4 results")
	})

	it("folds finished calls under one line that counts each source once, and shows live ones as rows", async () => {
		const done = await ssr(ToolCallsHost, { running: false })
		expect(done).toMatch(/2 tool calls<!--[^>]*--> · 3 sources|2 tool calls · 3 sources/u)
		const live = await ssr(ToolCallsHost, { running: true })
		expect(live).not.toContain("2 tool calls")
		expect(live).toContain("Reading 3 pages")
	})
})

const panel: ArtifactPanelProps = {
	id: "a1",
	kind: "page",
	title: "Landing page",
	source: "<h1>Hi</h1>",
	language: "html",
	versions: [{ id: "1", label: "v1" }, { id: "2", label: "v2" }],
	version: "2",
}

describe("K-ARTIFACT panel", () => {
	it("asks for the other side, steps through versions, and stops at the ends", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ArtifactPanel, panel)
			s.send(ArtifactPanelMessage.ClickedView({ view: "code" })).emitted(ArtifactPanelEvents.RequestedView({ id: "a1", view: "code" }))
			s.send(ArtifactPanelMessage.ClickedVersion({ direction: "previous" })).emitted(ArtifactPanelEvents.RequestedPickVersion({ id: "a1", version: "1" }))
			// the newest has no next
			s.send(ArtifactPanelMessage.ClickedVersion({ direction: "next" }))
			s.send(ArtifactPanelMessage.ClickedClose()).emitted(ArtifactPanelEvents.RequestedClose({ id: "a1" }))
			// code with no preview shows only its code
			const code = yield* Story.make(ArtifactPanel, { ...panel, language: "tsx" })
			code.send(ArtifactPanelMessage.ClickedView({ view: "preview" }))
		}))))

	it("previews a page in a sandbox that can't reach the app, and downloads it as a file", async () => {
		const html = await ssr(ArtifactPanel, panel)
		expect(html).toMatch(/<iframe[^>]*sandbox="allow-scripts"/u)
		expect(html).not.toContain("allow-same-origin")
		expect(html).toContain('download="landing-page.html"')
		expect(previewOf("markdown")).toBe("markdown")
		expect(previewOf("tsx")).toBe("none")
		expect(artifactFilename("Q3 / Board deck!", "markdown")).toBe("q3-board-deck.md")
		expect(downloadHref("a b", "x.html")).toBe("data:text/html;charset=utf-8,a%20b")
	})

	it("colors code by what each run is, and keeps every character", () => {
		const line = 'const total = 3 // "sum"'
		const runs = codeRuns(line, "ts")
		expect(runs.map((r) => r.text).join("")).toBe(line)
		expect(runs.filter((r) => r.kind !== "plain").map((r) => `${r.kind}:${r.text}`)).toEqual(["keyword:const", "number:3", 'comment:// "sum"'])
		expect(codeRuns('<a href="x">', "html").map((r) => r.kind)).toEqual(["tag", "plain", "string", "tag"])
	})
})

const reply: ConversationViewProps = {
	me: "me",
	actionsBelow: true,
	messages: [{
		id: "m1",
		actor: { id: "bot", name: "Assistant", kind: "agent" },
		body: "Use passkeys [1], they sync [2]. Unknown [9].",
		at: "2026-12-01T10:00:00Z",
		citations: sources,
		artifacts: [{ id: "a1", kind: "page", title: "Landing page", detail: "Web page" }],
	}],
}

describe("K-CONVERSATION sources and artifacts", () => {
	it("asks the app to open an artifact or the sources, and only for ones the reply has", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ConversationView, reply)
			s.send(ConversationViewMessage.ClickedArtifact({ message: "m1", artifact: "a1" }))
				.emitted(ConversationViewEvents.RequestedAction({ message: "m1", action: "open-artifact", choice: "a1" }))
			s.send(ConversationViewMessage.ClickedArtifact({ message: "m1", artifact: "nope" }))
			s.send(ConversationViewMessage.ClickedSources({ message: "m1" })).emitted(ConversationViewEvents.RequestedAction({ message: "m1", action: "sources" }))
		}))))

	it("turns markers into source chips, leaves unknown ones as text, and has no name line in a chat layout", async () => {
		const html = await ssr(ConversationView, reply)
		expect(html).toContain('aria-label="Source 1: Source 1 (site1.example)"')
		expect(html).toContain("[9]")
		expect(html).toContain("3 sources")
		expect(html).toContain("Landing page")
		expect(html).not.toMatch(/>Assistant</u)
	})
})

describe("composer controls and project knowledge", () => {
	it("picks an effort level once, and only a real one", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(EffortPicker, { value: "medium" })
			s.send({ _tag: "PickedEffort", value: "high" } as never).emitted(EffortPickerEvents.RequestedChange({ effort: "high" }))
			s.send({ _tag: "PickedEffort", value: "medium" } as never)
			s.send({ _tag: "PickedEffort", value: "extreme" } as never)
		}))))

	it("saves instructions only when they changed and fit, and removes only its own files", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const files = [{ id: "f1", name: "Brief.pdf", size: 1_000, addedAt: "2026-12-01T09:00:00Z" }]
			const s = yield* Story.make(ProjectKnowledge, { files, instructions: "Be brief.", now: "2026-12-01T10:00:00Z" })
			s.send({ _tag: "SubmittedInstructions", instructions: " Be brief. " } as never)
			s.send({ _tag: "SubmittedInstructions", instructions: "x".repeat(1_501) } as never)
			s.send({ _tag: "SubmittedInstructions", instructions: "Cite sources." } as never).emitted(ProjectKnowledgeEvents.RequestedInstructions({ instructions: "Cite sources." }))
			s.send({ _tag: "ClickedRemoveFile", id: "f9" } as never)
			s.send({ _tag: "ClickedRemoveFile", id: "f1" } as never).emitted(ProjectKnowledgeEvents.RequestedRemove({ id: "f1" }))
			expect(fileKind("Notes.final.docx")).toBe("DOCX")
		}))))
})
