import { Context, Effect, Layer, Ref } from "effect"
import { fromMarkdown, toMarkdown } from "../../../Blocks.ts"
import { sampleClock } from "../../shared/clock.ts"
import { ChatRefused } from "../domain/Chat.ts"
import { type CanvasDestination, type CanvasDraft, CANVAS_PROMPT_MAX, columnOf, type FillCite, type FillColumn, type FillProposal, type ListFill, type ListItem, withColumn } from "../domain/ChannelTools.ts"
import { Chat, ChatLive } from "./Chat.ts"

// The AI beside a channel's canvas and list. Asking starts a draft that fills in as the writer goes;
// the page reads it again until it's all in, or stops it. Filling a list column proposes a value per
// item with the messages it rests on. Drafts and fills are the reader's alone, and confirming one
// saves through `Chat`, the same save a click makes: the AI itself changes nothing.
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
	/** reads what people said and proposes a value of one column for the list's items; answers it, still reading */
	readonly fillList: (ask: { readonly conversation: string; readonly column: FillColumn }) => Effect.Effect<ListFill, ChatRefused>
	/** a fill as it stands */
	readonly fill: (id: string) => Effect.Effect<ListFill, ChatRefused>
	/** the reader's fill on this list nobody finished yet, if any */
	readonly openFill: (conversation: string) => Effect.Effect<ListFill | null>
	/** sets the column of these items (every pending one when null) to what the fill proposed */
	readonly applyFill: (apply: { readonly id: string; readonly items: ReadonlyArray<string> | null }) => Effect.Effect<ListFill, ChatRefused>
	/** leaves one item as it is */
	readonly skipFill: (skip: { readonly id: string; readonly item: string }) => Effect.Effect<ListFill, ChatRefused>
	readonly discardFill: (id: string) => Effect.Effect<void, ChatRefused>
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
		const current = Effect.fnUntraced(function* (id: string) {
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

		const fills = yield* Ref.make<ReadonlyArray<{ readonly fill: ListFill; readonly ready: number }>>([])
		const fillNow = Effect.fnUntraced(function* (id: string) {
			const now = yield* sampleClock
			const entry = (yield* Ref.get(fills)).find((e) => e.fill.id === id)
			if (entry === undefined) return yield* new ChatRefused({ reason: "That fill is gone. Ask again." })
			return entry.fill.status === "reading" && now >= entry.ready ? { ...entry.fill, status: "ready" as const } : entry.fill
		})
		const putFill = (fill: ListFill) => Ref.update(fills, (all) => all.map((e) => (e.fill.id === fill.id ? { ...e, fill } : e)))
		/** settles proposals; a fill with none left waiting is done */
		const settleFill = (fill: ListFill, items: ReadonlyArray<string>, status: "applied" | "skipped"): ListFill => {
			const proposals = fill.proposals.map((p) => (p.status === "pending" && items.includes(p.item) ? { ...p, status } : p))
			return { ...fill, proposals, status: proposals.some((p) => p.status === "pending") ? fill.status : "done" }
		}
		const readyFill = (id: string) => Effect.flatMap(fillNow(id), (fill) =>
			fill.status === "ready" ? Effect.succeed(fill) : Effect.fail(new ChatRefused({ reason: fill.status === "reading" ? "The AI is still reading. Wait a moment." : "That fill was already settled." })))

		return ChannelAi.of({
			askCanvas: Effect.fnUntraced(function* (ask) {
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
			openDraft: Effect.fnUntraced(function* (conversation) {
				const entry = (yield* Ref.get(store)).findLast((e) => e.draft.conversation === conversation && (e.draft.status === "writing" || e.draft.status === "draft"))
				return entry === undefined ? null : yield* current(entry.draft.id).pipe(Effect.orElseSucceed(() => null))
			}),
			stop: Effect.fnUntraced(function* (id) {
				const now = yield* sampleClock
				const entry = (yield* Ref.get(store)).find((e) => e.draft.id === id)
				if (entry === undefined || entry.draft.status !== "writing") return
				const count = shown(entry, now).text.split(" ").filter((w) => w !== "").length
				yield* Ref.update(store, (all) => all.map((e) => (e.draft.id === id ? { ...e, stopped: count, draft: { ...e.draft, status: "draft" as const, text: e.full.split(" ").slice(0, count).join(" ") } } : e)))
			}),
			settle: Effect.fnUntraced(function* ({ id, destination, text }) {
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
			fillList: Effect.fnUntraced(function* ({ conversation, column }) {
				const unreachable = () => new ChatRefused({ reason: "Couldn’t reach the list. Try again." })
				const tools = yield* chat.tools(conversation).pipe(Effect.mapError(unreachable))
				if (tools.list === null) return yield* new ChatRefused({ reason: "This channel has no list yet." })
				if (tools.list.items.length === 0) return yield* new ChatRefused({ reason: "The list is empty. Add items first." })
				// the channel first, then the reader's other conversations, newest messages of each
				const workspace = yield* chat.workspace.pipe(Effect.mapError(unreachable))
				const others = workspace.conversations.filter((c) => c.id !== conversation && c.archived !== true).slice(0, 12).map((c) => c.id)
				const said = (yield* Effect.forEach([conversation, ...others], (id) => chat.conversation(id, 30).pipe(
					Effect.map((d) => d.messages.filter((m) => m.deleted !== true && m.actor.kind === "person" && m.body.trim() !== "").map((m) => ({ message: m.id, conversation: id, who: m.actor.name, whoId: m.actor.id, text: m.body, at: m.at }))),
					Effect.orElseSucceed(() => []),
				), { concurrency: "unbounded" })).flat()
				const people = workspace.people.filter((p) => p.kind === "person")
				const n = yield* Ref.updateAndGet(counter, (x) => x + 1)
				const started = yield* sampleClock
				const proposals = tools.list.items.flatMap((item) => propose(item, column, said, people))
				const fill: ListFill = { id: `list-fill-${n}`, conversation, column, status: "reading", proposals, read: said.length, at: new Date(started).toISOString() }
				// a fill asked for again on the same list puts the last one away
				yield* Ref.update(fills, (all) => [...all.map((e) => (e.fill.conversation === conversation && (e.fill.status === "reading" || e.fill.status === "ready") ? { ...e, fill: { ...e.fill, status: "discarded" as const } } : e)), { fill, ready: started + 1200 }])
				return fill
			}),
			fill: fillNow,
			openFill: Effect.fnUntraced(function* (conversation) {
				const entry = (yield* Ref.get(fills)).findLast((e) => e.fill.conversation === conversation && (e.fill.status === "reading" || e.fill.status === "ready"))
				return entry === undefined ? null : yield* fillNow(entry.fill.id).pipe(Effect.orElseSucceed(() => null))
			}),
			applyFill: Effect.fnUntraced(function* ({ id, items }) {
				const fill = yield* readyFill(id)
				const picked = fill.proposals.filter((p) => p.status === "pending" && (items === null || items.includes(p.item)))
				if (picked.length === 0) return yield* new ChatRefused({ reason: "Nothing left to apply." })
				const tools = yield* chat.tools(fill.conversation).pipe(Effect.mapError(() => new ChatRefused({ reason: "Couldn’t reach the list. Try again." })))
				const at = yield* iso
				// each item as it is now, with only the column changed; an item since removed is skipped
				const present = picked.filter((p) => tools.list?.items.some((i) => i.id === p.item) === true)
				yield* Effect.forEach(present, (p) => chat.changeListItem({ conversation: fill.conversation, item: withColumn(tools.list!.items.find((i) => i.id === p.item)!, fill.column, p.value), at }), { discard: true })
				const gone = picked.filter((p) => !present.includes(p)).map((p) => p.item)
				const next = settleFill(settleFill(fill, present.map((p) => p.item), "applied"), gone, "skipped")
				yield* putFill(next)
				return next
			}),
			skipFill: Effect.fnUntraced(function* ({ id, item }) {
				const next = settleFill(yield* readyFill(id), [item], "skipped")
				yield* putFill(next)
				return next
			}),
			discardFill: Effect.fnUntraced(function* (id) {
				const fill = yield* fillNow(id)
				if (fill.status === "done" || fill.status === "discarded") return
				yield* putFill({ ...fill, status: "discarded" })
			}),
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
		const steps = canvas.split("\n").filter((l) => /^(- |\d+\. )/u.test(l)).map((l) => (l.startsWith("- [x] ") ? l : `- [ ] ${l.replace(/^(- \[ \] |- |\d+\. )/u, "")}`)).slice(0, 8)
		return `## ${title}: checklist\n\n${(steps.length === 0 ? ["- [ ] Agree on what done means", "- [ ] Name an owner for each part", "- [ ] Set a date to check in"] : steps).join("\n")}${from}`
	}
	if (/summar|tl;?dr|recap|decid/u.test(lower)) {
		return `## Where ${title} stands\n\n${(points.length === 0 ? ["Nothing decided on the canvas yet."] : points).map((p) => `- ${p}`).join("\n")}${from}\n\n### Still open\n- Who signs off, and by when?`
	}
	return `## ${prompt.split("\n")[0]}\n\n${headings.length === 0 ? `A first pass for ${title}.` : `Built on ${headings.join(", ")}.`}\n\n${(points.length === 0 ? ["Start with the goal", "Then the plan", "Then who does what"] : points).map((p) => `- ${p}`).join("\n")}${from}`
}

// --- the sample's list fill ------------------------------------------------------------------------------

type Said = { readonly message: string; readonly conversation: string; readonly who: string; readonly whoId: string; readonly text: string; readonly at: string }

const STOP = new Set(["with", "from", "that", "this", "have", "will", "into", "about", "your", "their", "there", "what", "when", "launch", "team", "page"])
const wordsOf = (text: string) => new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !STOP.has(w)).map((w) => w.replace(/s$/u, "")))
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
const day = (d: Date) => d.toISOString().slice(0, 10)

/** The day a message names as a deadline, from when it was sent: "by Friday", "on the 18th", "by Dec 12". */
export const dueIn = (text: string, sent: string): string | null => {
	const at = new Date(sent)
	const lower = text.toLowerCase()
	const weekday = /\b(?:by|on|before|due) (sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/u.exec(lower)
	if (weekday !== null) {
		const ahead = (WEEKDAYS.indexOf(weekday[1]!) - at.getUTCDay() + 7) % 7 || 7
		return day(new Date(at.getTime() + ahead * 86_400_000))
	}
	const nth = /\b(?:by|on|before) the (\d{1,2})(?:st|nd|rd|th)\b/u.exec(lower)
	if (nth !== null) {
		const date = Number(nth[1])
		const month = at.getUTCDate() <= date ? at.getUTCMonth() : at.getUTCMonth() + 1
		return day(new Date(Date.UTC(at.getUTCFullYear(), month, date)))
	}
	const named = /\b(?:by|on|before) (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* (\d{1,2})\b/u.exec(lower)
	if (named !== null) {
		const then = new Date(Date.UTC(at.getUTCFullYear(), MONTHS.indexOf(named[1]!), Number(named[2])))
		return day(then < at ? new Date(Date.UTC(at.getUTCFullYear() + 1, then.getUTCMonth(), then.getUTCDate())) : then)
	}
	return null
}

/** What the messages about an item say its column should be, if anything new. */
const propose = (item: ListItem, column: FillColumn, said: ReadonlyArray<Said>, people: ReadonlyArray<{ readonly id: string; readonly name: string }>): ReadonlyArray<FillProposal> => {
	const words = wordsOf(item.title)
	const about = said.filter((m) => [...wordsOf(m.text)].filter((w) => words.has(w)).length >= Math.min(2, words.size))
	const pick = (test: (m: Said) => string | null): FillProposal[] => {
		// the newest message that says something wins
		const found = [...about].sort((a, b) => b.at.localeCompare(a.at)).flatMap((m) => { const value = test(m); return value === null ? [] : [{ m, value }] })[0]
		if (found === undefined || found.value === columnOf(item, column)) return []
		const cite: FillCite = { message: found.m.message, conversation: found.m.conversation, who: found.m.who, text: found.m.text.length > 140 ? `${found.m.text.slice(0, 139)}…` : found.m.text }
		return [{ item: item.id, value: found.value, status: "pending", cites: [cite] }]
	}
	switch (column) {
		case "status": return pick((m) => /\b(done|shipped|merged|signed off|finished|delivered|are in|is in|went out)\b/iu.test(m.text) ? "done"
			: /\b(blocked|stuck|waits? on|waiting on|can['’]t start)\b/iu.test(m.text) ? "blocked"
			: /\b(working on|started|drafting|in progress)\b/iu.test(m.text) ? "doing" : null)
		case "priority": return pick((m) => /\b(urgent|asap|blocker|critical|customers? (say|report|hit))\b/iu.test(m.text) ? "p0" : /\b(soon|important|this week)\b/iu.test(m.text) ? "p1" : null)
		// who says they'll do it, or who's asked to and says yes
		case "owner": return pick((m) => (/\b(i['’]ll|i will|i can take|i['’]m taking)\b/iu.test(m.text) && people.some((p) => p.id === m.whoId) ? m.whoId : null))
		case "due": return pick((m) => dueIn(m.text, m.at))
	}
}

/** The implementation the app runs. Swap in your backend's Layer here. */
export const ChannelAiLive = ChannelAi.sample.pipe(Layer.provide(ChatLive))
