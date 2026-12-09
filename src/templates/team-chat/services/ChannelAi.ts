import { Context, Effect, Layer, Ref } from "effect"
import { fromMarkdown, toMarkdown } from "../../../Blocks.ts"
import { sampleClock } from "../../shared/clock.ts"
import { ChatRefused } from "../domain/Chat.ts"
import { type CanvasDestination, type CanvasDraft, CANVAS_PROMPT_MAX } from "../domain/ChannelTools.ts"
import { Chat, ChatLive } from "./Chat.ts"

// The AI beside a channel's canvas. Asking starts a draft that fills in as the writer goes; the page
// reads it again until it's all in, or stops it. A draft is the reader's alone, and confirming saves
// the canvas through `Chat`, the same save their typing makes: the AI itself changes nothing.
//
// To use your model, implement `ChannelAi` over your backend and point `ChannelAiLive` at it.

export class ChannelAi extends Context.Service<ChannelAi, {
	/** starts a draft for a channel's canvas; answers it, still writing */
	readonly askCanvas: (ask: { readonly conversation: string; readonly prompt: string; readonly fromConversation: boolean }) => Effect.Effect<CanvasDraft, ChatRefused>
	/** a draft as it stands: the text so far while the writer is still going */
	readonly draft: (id: string) => Effect.Effect<CanvasDraft, ChatRefused>
	/** the reader's draft on this canvas nobody settled yet, if any */
	readonly openDraft: (conversation: string) => Effect.Effect<CanvasDraft | null>
	/** stops the writer: what it wrote so far is the draft */
	readonly stop: (id: string) => Effect.Effect<void, ChatRefused>
	/** puts the draft on the canvas as the reader left it; answers where it went */
	readonly settle: (settle: { readonly id: string; readonly destination: CanvasDestination; readonly text: string }) => Effect.Effect<string, ChatRefused>
	readonly discard: (id: string) => Effect.Effect<void, ChatRefused>
}>()("team-chat/ChannelAi") {
	static readonly sample = Layer.effect(ChannelAi, Effect.gen(function* () {
		const chat = yield* Chat
		const store = yield* Ref.make<ReadonlyArray<{ readonly draft: CanvasDraft; readonly full: string; readonly started: number; readonly stopped: number | null }>>([])
		const counter = yield* Ref.make(0)
		const iso = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())

		// a first word after half a second, then about fifty words a second
		const shown = (entry: { readonly full: string; readonly started: number; readonly stopped: number | null }, now: number) => {
			const words = entry.full.split(" ")
			const count = entry.stopped ?? Math.max(0, Math.min(words.length, Math.floor((now - entry.started - 500) / 60) * 3))
			return { text: words.slice(0, count).join(" "), done: count >= words.length || entry.stopped !== null }
		}
		const change = (id: string, f: (draft: CanvasDraft) => CanvasDraft) => Ref.update(store, (all) => all.map((e) => (e.draft.id === id ? { ...e, draft: f(e.draft) } : e)))
		const current = (id: string) => Effect.gen(function* () {
			const now = yield* sampleClock
			const entry = (yield* Ref.get(store)).find((e) => e.draft.id === id)
			if (entry === undefined) return yield* new ChatRefused({ reason: "That draft is gone. Ask again." })
			if (entry.draft.status !== "writing") return entry.draft
			const { text, done } = shown(entry, now)
			const draft: CanvasDraft = { ...entry.draft, text, status: done ? "draft" : "writing" }
			if (done) yield* change(id, () => draft)
			return draft
		})
		const mine = (id: string) => Effect.flatMap(current(id), (draft) => draft.status === "writing" || draft.status === "draft" ? Effect.succeed(draft) : Effect.fail(new ChatRefused({ reason: "That draft was already settled." })))
		const blocksOf = (text: string) => {
			let n = 0
			return fromMarkdown(text, () => `ai-${Date.now().toString(36)}-${n++}`)
		}

		return ChannelAi.of({
			askCanvas: (ask) => Effect.gen(function* () {
				const prompt = ask.prompt.trim()
				if (prompt === "") return yield* new ChatRefused({ reason: "Say what to write first." })
				if (prompt.length > CANVAS_PROMPT_MAX) return yield* new ChatRefused({ reason: "That’s too long to ask. Keep it under 1,000 characters." })
				const tools = yield* chat.tools(ask.conversation).pipe(Effect.mapError(() => new ChatRefused({ reason: "Couldn’t reach the canvas. Try again." })))
				if (tools.canvas === null) return yield* new ChatRefused({ reason: "This channel has no canvas yet." })
				const said = ask.fromConversation
					? yield* chat.conversation(ask.conversation, 40).pipe(
						Effect.map((d) => d.messages.filter((m) => m.deleted !== true && m.actor.kind === "person" && m.body.trim() !== "").slice(-8)),
						Effect.orElseSucceed(() => []),
					)
					: []
				const n = yield* Ref.updateAndGet(counter, (x) => x + 1)
				const started = yield* sampleClock
				const draft: CanvasDraft = { id: `canvas-ai-${n}`, conversation: ask.conversation, prompt, fromConversation: ask.fromConversation, status: "writing", text: "", at: new Date(started).toISOString() }
				const full = write(prompt, tools.canvas.title, toMarkdown(tools.canvas.blocks), said.map((m) => ({ who: m.actor.name, body: m.body.split("\n")[0] ?? "" })))
				// a draft asked for again on the same canvas puts the last one away
				yield* Ref.update(store, (all) => [...all.map((e) => (e.draft.conversation === ask.conversation && (e.draft.status === "writing" || e.draft.status === "draft") ? { ...e, draft: { ...e.draft, status: "discarded" as const } } : e)), { draft, full, started, stopped: null }])
				return draft
			}),
			draft: current,
			openDraft: (conversation) => Effect.gen(function* () {
				const entry = (yield* Ref.get(store)).findLast((e) => e.draft.conversation === conversation && (e.draft.status === "writing" || e.draft.status === "draft"))
				return entry === undefined ? null : yield* current(entry.draft.id).pipe(Effect.orElseSucceed(() => null))
			}),
			stop: (id) => Effect.gen(function* () {
				const now = yield* sampleClock
				const entry = (yield* Ref.get(store)).find((e) => e.draft.id === id)
				if (entry === undefined || entry.draft.status !== "writing") return
				const count = shown(entry, now).text.split(" ").filter((w) => w !== "").length
				yield* Ref.update(store, (all) => all.map((e) => (e.draft.id === id ? { ...e, stopped: count, draft: { ...e.draft, status: "draft" as const, text: e.full.split(" ").slice(0, count).join(" ") } } : e)))
			}),
			settle: ({ id, destination, text }) => Effect.gen(function* () {
				const draft = yield* mine(id)
				if (draft.status === "writing") return yield* new ChatRefused({ reason: "The AI is still writing. Stop it or wait." })
				const body = text.trim()
				if (body === "") return yield* new ChatRefused({ reason: "The draft is empty. Write something or discard it." })
				const tools = yield* chat.tools(draft.conversation).pipe(Effect.mapError(() => new ChatRefused({ reason: "Couldn’t reach the canvas. Try again." })))
				if (tools.canvas === null) return yield* new ChatRefused({ reason: "That canvas is gone." })
				const at = yield* iso
				const blocks = destination === "replace" ? blocksOf(body) : [...tools.canvas.blocks, ...blocksOf(body)]
				yield* chat.saveCanvas({ conversation: draft.conversation, blocks, at })
				const note = destination === "replace" ? `Replaced ${tools.canvas.title}.` : `Added to ${tools.canvas.title}.`
				yield* change(id, (d) => ({ ...d, status: "applied", text: body, note }))
				return note
			}),
			discard: (id) => Effect.asVoid(Effect.flatMap(mine(id), () => change(id, (d) => ({ ...d, status: "discarded" })))),
		})
	}))
}

/** The sample writer: Markdown grounded in the canvas and, when asked, what the channel said. */
const write = (prompt: string, title: string, canvas: string, said: ReadonlyArray<{ readonly who: string; readonly body: string }>) => {
	const headings = canvas.split("\n").filter((l) => /^#{1,3} /u.test(l)).map((l) => l.replace(/^#+ /u, "")).slice(0, 6)
	const points = canvas.split("\n").filter((l) => /^(- |\d+\. |- \[[ x]\] )/u.test(l)).map((l) => l.replace(/^(- \[[ x]\] |- |\d+\. )/u, "")).slice(0, 6)
	const heard = said.map((m) => `${m.who}: ${m.body}`)
	const from = heard.length === 0 ? "" : `\n\n### From the conversation\n${heard.map((h) => `- ${h}`).join("\n")}`
	const lower = prompt.toLowerCase()
	if (/checklist|to-?do|tasks?/u.test(lower)) {
		// what the canvas already ticked stays ticked
		const steps = canvas.split("\n").filter((l) => /^(- |\d+\. )/u.test(l)).map((l) => (/^- \[x\] /u.test(l) ? l : `- [ ] ${l.replace(/^(- \[ \] |- |\d+\. )/u, "")}`)).slice(0, 8)
		return `## ${title}: checklist\n\n${(steps.length === 0 ? ["- [ ] Agree on what done means", "- [ ] Name an owner for each part", "- [ ] Set a date to check in"] : steps).join("\n")}${from}`
	}
	if (/summar|tl;?dr|recap|decid/u.test(lower)) {
		return `## Where ${title} stands\n\n${(points.length === 0 ? ["Nothing decided on the canvas yet."] : points).map((p) => `- ${p}`).join("\n")}${from}\n\n### Still open\n- Who signs off, and by when?`
	}
	return `## ${prompt.split("\n")[0]}\n\n${headings.length === 0 ? `A first pass for ${title}.` : `Built on ${headings.join(", ")}.`}\n\n${(points.length === 0 ? ["Start with the goal", "Then the plan", "Then who does what"] : points).map((p) => `- ${p}`).join("\n")}${from}`
}

/** The implementation the app runs. Swap in your backend's Layer here. */
export const ChannelAiLive = ChannelAi.sample.pipe(Layer.provide(ChatLive))
