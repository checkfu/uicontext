import { Duration, Effect, SubscriptionRef } from "effect"
import type { Bot, Entry, MemoryEntry, Session } from "../domain/Bot.ts"
import { formatMoney } from "../../../domain/Format.ts"
import { seed, type State } from "./seed.ts"

// The size case, beside the sample in seed.ts: 100 bots; Juno with 5,000 messages, 500 things it
// remembers, files sent both ways, 40 actions and 20 questions still waiting; the launch group with
// 4,700 more, its four bots answering in turn; and Juno's computer on, its screen moving while it answers. Generated the same way every time, so measurements compare.

const topics = ["wholesale orders", "the holiday blend", "Guji stock", "café prices", "refunds", "label proofs", "the Monday briefing", "shipping delays"]
const groups = ["Decisions", "How Bea works", "Accounts", "Suppliers", "Rules", "Prices", "Shipping", "Wholesale"]
const names = ["Ada", "Bram", "Cleo", "Dex", "Esme", "Finn", "Gus", "Hana", "Ivo", "Jade"]
const kinds = ["Ops", "Sales", "Support", "Research", "Content", "Finance", "Hiring", "Inventory", "Social", "Data"]

const fileOf = (i: number) =>
	i % 3 === 0 ? { id: `f${i}`, name: `orders-week-${i}.csv`, size: 48_000 + i * 31, type: "text/csv" }
		: i % 3 === 1 ? { id: `f${i}`, name: `label-proof-${i}.png`, size: 2_400_000 + i * 977, type: "image/png" }
		: { id: `f${i}`, name: `supplier-contract-${i}.pdf`, size: 820_000 + i * 113, type: "application/pdf" }

export const hugeSeed = (now: number): State => {
	const base = seed(now)
	const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
	const entries: Array<Entry> = []
	for (let i = 0; i < 5000; i++) {
		const minutes = (5000 - i) * 7
		const topic = topics[i % topics.length]!
		if (i % 120 === 60) {
			entries.push({
				_tag: "Action", id: `h-act-${i}`, from: "juno", at: at(minutes), title: `Order ${2 + (i % 9)} bags for ${topic}`, tool: "supplier.order", state: { _tag: "Pending" },
				fields: [{ label: "Supplier", value: "Halden Imports" }, { label: "Total", value: formatMoney(1200 + i, "USD", {}, "en-US") }],
				choices: [{ id: "approve", label: "Approve", primary: true }, { id: "later", label: "Not now", dismiss: true }],
			})
		} else if (i % 250 === 125) {
			entries.push({ _tag: "Question", id: `h-ask-${i}`, from: "juno", at: at(minutes), question: `Should I keep watching ${topic}?`, detail: "I'll check it every Monday." })
		} else if (i % 50 === 25) {
			entries.push({ _tag: "Event", id: `h-ev-${i}`, at: at(minutes), icon: "memory", text: "Remembered", subject: `Notes on ${topic}` })
		} else if (i % 2 === 0) {
			entries.push({ _tag: "Person", id: `h-p-${i}`, at: at(minutes), text: `Message ${i + 1}: where are we on ${topic}?`, mentions: [], ...(i % 26 === 0 ? { files: [fileOf(i)] } : {}) })
		} else {
			entries.push({
				_tag: "Reply", id: `h-r-${i}`, from: "juno", at: at(minutes), status: "done", model: "Quill 4", cost: 0.01 + (i % 7) / 100,
				text: i % 10 === 1
					? `Here's where **${topic}** stands:\n\n- ${i % 40} orders this week\n- ${i % 13} waiting on stock\n- next delivery Thursday\n\nI'll keep an eye on it.`
					: `On ${topic}: ${"everything is on track, and I'll tell you if that changes. ".repeat(1 + (i % 3))}`,
			})
		}
	}
	const memory: ReadonlyArray<MemoryEntry> = Array.from({ length: 500 }, (_, i) => ({
		id: `h-m-${i}`, text: `${topics[i % topics.length]!.replace(/^./u, (c) => c.toUpperCase())}: note ${i + 1}, kept from the chat on day ${1 + (i % 60)}.`,
		state: i % 10 === 0 ? "proposed" : "remembered", savedAt: at(i * 90), source: { label: i % 4 === 0 ? "Instructions" : "Chat" }, group: groups[i % groups.length]!,
	}))
	const template = base.bots[0]!
	const more: ReadonlyArray<Bot> = Array.from({ length: 100 - base.bots.length }, (_, i) => ({
		...template, id: `h-bot-${i}`, name: `${names[i % names.length]} ${kinds[Math.floor(i / names.length) % kinds.length]}`, role: `${kinds[i % kinds.length]} helper`,
		primary: false, pinned: false, unread: i % 7 === 0, status: `Watching ${topics[i % topics.length]}.`, at: at(30 + i * 11),
	}))
	// the launch group's history: the people's messages and the replies, each bot answering in turn
	const members = ["juno", "otto", "pip", "wren"]
	const said = entries.flatMap((e, i): ReadonlyArray<Entry> =>
		e._tag === "Reply" ? [{ ...e, id: `g-${e.id}`, from: members[i % members.length]! }] : e._tag === "Person" ? [{ ...e, id: `g-${e.id}` }] : [])
	const launch = base.groupSessions["holiday-blend"]!
	const juno = base.sessions["juno"]!
	const sessions: Record<string, Session> = { ...base.sessions, juno: { ...juno, entries: [...entries, ...juno.entries] } }
	for (const bot of more) sessions[bot.id] = { bot: bot.id, running: false, entries: [], screen: juno.screen }
	return { ...base, bots: [...base.bots, ...more], sessions, groupSessions: { ...base.groupSessions, "holiday-blend": { ...launch, entries: [...said, ...launch.entries] } }, memory: { ...base.memory, juno: [...memory, ...(base.memory["juno"] ?? [])] } }
}

const words = "I checked the wholesale orders against last week and the Guji stock against the reorder point. Two cafés asked for more, and one is late paying. ".split(" ")

/**
 * Juno works and answers fast: its computer's screen moves ten times a second and its reply grows by
 * about 120 words a second, until the person stops it. For measuring a conversation that streams.
 */
export const streamHuge = (state: SubscriptionRef.SubscriptionRef<State>) =>
	Effect.gen(function* () {
		const live: Entry = { _tag: "Reply", id: "h-live", from: "juno", at: new Date().toISOString(), startedAt: new Date().toISOString(), status: "working", text: "", doing: "Reading orders" }
		yield* SubscriptionRef.update(state, (s) => ({
			...s,
			sessions: { ...s.sessions, juno: { ...s.sessions["juno"]!, running: true, screen: { ...s.sessions["juno"]!.screen, state: "live" as const },
				entries: [...s.sessions["juno"]!.entries, live] } },
		}))
		for (let tick = 0; ; tick++) {
			yield* Effect.sleep(Duration.millis(100))
			yield* SubscriptionRef.update(state, (s) => {
				const session = s.sessions["juno"]!
				if (!session.running) return s
				const entries = session.entries.map((e) => (e.id === "h-live" && e._tag === "Reply" ? { ...e, text: `${e.text}${words.slice((tick * 12) % words.length, (tick * 12) % words.length + 12).join(" ")} ` } : e))
				const lines = session.screen.page.lines
				return { ...s, sessions: { ...s.sessions, juno: { ...session, entries, screen: { ...session.screen, page: { ...session.screen.page, highlight: tick % Math.max(1, lines.length) } } } } }
			})
		}
	})
