import { Context, Effect, Layer, Ref } from "effect"
import { toMarkdown } from "../../../Blocks.ts"
import { read, roundTrip, sampleFixture, sampleTime, type Unreachable } from "../../shared/sample.ts"
import {
	type Address,
	type ChangeReceipt,
	type Contact,
	type Draft,
	type InviteResponse,
	isMe,
	type Label,
	MailNotFound,
	MailRefused,
	me,
	type Message,
	type Outgoing,
	type Settings,
	snippetOf,
	snoozeOver,
	type Thread,
	type ThreadChange,
	type ThreadSummary,
	validEmail,
} from "../domain/Mail.ts"
import { emptyState, type MailState, sampleContacts, seedState, worstState } from "./seed.ts"
import { sampleClock } from "../../shared/clock.ts"

// Every read and write the mail client makes goes through this service. Queries and Commands
// capture it; no page names it. To use your mail server, implement `Mail` (over JMAP, IMAP behind
// an API, or your own) and point `MailLive` at your Layer.
//
// Two things a backend must do for the client to feel safe: keep each change's previous state so
// `undo` can put it back, and hold an outgoing message until its `at`, so Undo send can take it back.

/** Which sample the in-memory service starts from; tests provide `Layer.succeed(MailFixture, "worst")`. */
export const MailFixture: Context.Reference<"sample" | "worst" | "empty"> = Context.Reference<"sample" | "worst" | "empty">("email/MailFixture", {
	defaultValue: () => "sample",
})

/** The undo window for a send, in milliseconds. */
export const UNDO_SEND_MS = 5_000

/** The largest message a send takes, attachments included. */
export const MAX_MESSAGE_BYTES = 25 * 1024 * 1024

export class Mail extends Context.Service<Mail, {
	/** every conversation, as rows; sends that are due go out first */
	readonly threads: Effect.Effect<ReadonlyArray<ThreadSummary>, Unreachable>
	readonly thread: (id: string) => Effect.Effect<Thread, MailNotFound | Unreachable>
	readonly labels: Effect.Effect<ReadonlyArray<Label>, Unreachable>
	readonly createLabel: (name: string) => Effect.Effect<Label, MailRefused>
	/** people you've written with, most often first */
	readonly contacts: Effect.Effect<ReadonlyArray<Contact>, Unreachable>
	/** changes conversations, and keeps what they were so the change can be undone */
	readonly change: (ids: ReadonlyArray<string>, change: ThreadChange) => Effect.Effect<ChangeReceipt, MailRefused>
	/** puts back what a change changed; refused once it's too old to undo */
	readonly undo: (receipt: string) => Effect.Effect<void, MailRefused>
	/** marks a conversation read as it's opened; not a change to undo */
	readonly markRead: (id: string) => Effect.Effect<void>
	readonly respond: (message: string, response: InviteResponse) => Effect.Effect<void, MailNotFound>
	readonly unsubscribe: (thread: string) => Effect.Effect<void, MailNotFound>
	/** sends this sender's mail to spam, now and later; undo lets them back in */
	readonly block: (email: string) => Effect.Effect<ChangeReceipt, MailRefused>
	readonly drafts: Effect.Effect<ReadonlyArray<Draft>, Unreachable>
	readonly saveDraft: (draft: Draft) => Effect.Effect<Draft>
	readonly deleteDraft: (id: string) => Effect.Effect<void>
	/** messages waiting to go: in their undo window or scheduled */
	readonly outbox: Effect.Effect<ReadonlyArray<Outgoing>, Unreachable>
	/** queues a message to go at `at`, or after the undo window; the draft leaves Drafts */
	readonly send: (draft: Draft, at: string | null) => Effect.Effect<Outgoing, MailRefused>
	/** takes a queued message back before it goes: it's a draft again */
	readonly cancelSend: (id: string) => Effect.Effect<Draft, MailRefused>
	readonly settings: Effect.Effect<Settings, Unreachable>
	readonly saveSettings: (settings: Settings) => Effect.Effect<Settings, MailRefused>
}>()("email/Mail") {
	/**
	 * An in-memory mailbox with a short delay on every call. `MailFixture`, or in development
	 * `?fixture=worst` or `?fixture=empty` in the page's URL, starts from the stress case or an empty
	 * inbox instead.
	 */
	static readonly sample = Layer.effect(Mail, Effect.gen(function* () {
		const time = yield* sampleTime
		const fixture = sampleFixture() ?? (yield* Effect.service(MailFixture))
		const state = yield* Ref.make<MailState>(fixture === "worst" ? worstState(time) : fixture === "empty" ? emptyState(time) : seedState(time))
		const journal = yield* Ref.make<ReadonlyMap<string, { readonly before: ReadonlyArray<Thread>; readonly blocked: ReadonlyArray<string> }>>(new Map())
		const ids = yield* Ref.make(0)
		const now = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
		const freshId = (prefix: string) => Effect.map(Ref.updateAndGet(ids, (n) => n + 1), (n) => `${prefix}${n}`)

		// what the outbox has that is due becomes a sent message
		const deliver = Effect.gen(function* () {
			const at = yield* now
			const s = yield* Ref.get(state)
			const due = s.outbox.filter((o) => o.at <= at)
			if (due.length === 0) return
			let threads = s.threads
			for (const o of due) {
				const signature = o.draft.signature === null ? undefined : s.settings.signatures.find((x) => x.id === o.draft.signature)
				const text = toMarkdown(o.draft.body).trim()
				const message: Message = {
					id: `${o.id}-sent`, from: me, to: o.draft.to, cc: [...o.draft.cc, ...o.draft.bcc], at: o.at,
					body: signature === undefined ? text : `${text}\n\n${signature.body}`, quoted: o.draft.quoted,
					attachments: o.draft.attachments, invite: null, unread: false,
				}
				const reply = o.draft.thread === null ? undefined : threads.find((t) => t.id === o.draft.thread)
				threads = reply === undefined
					? [{ id: `t-${o.id}`, subject: o.draft.subject.trim() === "" ? "(no subject)" : o.draft.subject.trim(), kind: "person", labels: [], starred: false, inbox: false, spam: false, trash: false, snoozedUntil: null, list: null, messages: [message] }, ...threads]
					: threads.map((t) => (t.id === reply.id ? { ...t, messages: [...t.messages, message] } : t))
			}
			yield* Ref.set(state, { ...s, threads, outbox: s.outbox.filter((o) => o.at > at) })
		})

		const find = (id: string) => Effect.flatMap(Ref.get(state), (s) => {
			const t = s.threads.find((x) => x.id === id)
			return t === undefined ? Effect.fail(new MailNotFound({ id })) : Effect.succeed(t)
		})
		const edit = (id: string, f: (t: Thread) => Thread) => Ref.update(state, (s) => ({ ...s, threads: s.threads.map((t) => (t.id === id ? f(t) : t)) }))

		const applied = (t: Thread, change: ThreadChange): Thread => {
			switch (change._tag) {
				case "Archive": return { ...t, inbox: false, snoozedUntil: null }
				case "MoveToInbox": return { ...t, inbox: true, trash: false, spam: false, snoozedUntil: null }
				case "Trash": return { ...t, trash: true }
				case "Spam": return { ...t, spam: true }
				case "Star": return { ...t, starred: change.on }
				case "Read": return { ...t, messages: t.messages.map((m) => ({ ...m, unread: !change.on })) }
				case "Label": return { ...t, labels: change.on ? [...new Set([...t.labels, change.label])] : t.labels.filter((l) => l !== change.label) }
				case "Labels": return { ...t, labels: [...new Set([...t.labels, ...change.add])].filter((l) => !change.remove.includes(l)) }
				case "Snooze": return { ...t, inbox: false, snoozedUntil: change.until }
			}
		}

		const remember = Effect.fnUntraced(function* (before: ReadonlyArray<Thread>, change: ThreadChange, blocked: ReadonlyArray<string>) {
			const id = yield* freshId("c")
			// a short memory, as a server would keep: the last 50 changes can be undone
			yield* Ref.update(journal, (j) => new Map([...[...j.entries()].slice(-49), [id, { before, blocked }]]))
			return { id, change, count: before.length }
		})

		return Mail.of({
			threads: read(Effect.gen(function* () {
				yield* deliver
				const at = yield* now
				return (yield* Ref.get(state)).threads.map((t) => summarize(t, at))
			})),
			thread: (id) => read(Effect.andThen(deliver, find(id))),
			labels: read(Effect.map(Ref.get(state), (s) => s.labels)),
			createLabel: (name) => roundTrip(Effect.gen(function* () {
				const clean = name.trim()
				if (clean === "") return yield* new MailRefused({ reason: "Give the label a name." })
				const s = yield* Ref.get(state)
				const existing = s.labels.find((l) => l.name.toLowerCase() === clean.toLowerCase())
				if (existing !== undefined) return existing
				const palette = ["#2563eb", "#16a34a", "#d97706", "#7c3aed", "#db2777", "#0891b2", "#71717a"]
				const label: Label = { id: `l${yield* freshId("")}`, name: clean, color: palette[s.labels.length % palette.length]! }
				yield* Ref.set(state, { ...s, labels: [...s.labels, label] })
				return label
			})),
			contacts: read(Effect.map(Ref.get(state), (s) => contactsOf(s))),
			change: (ids, change) => roundTrip(Effect.gen(function* () {
				if (ids.length === 0) return yield* new MailRefused({ reason: "Pick a conversation first." })
				const s = yield* Ref.get(state)
				if (change._tag === "Label" && !s.labels.some((l) => l.id === change.label)) return yield* new MailRefused({ reason: "That label no longer exists." })
				if (change._tag === "Labels" && change.add.some((id) => !s.labels.some((l) => l.id === id))) return yield* new MailRefused({ reason: "That label no longer exists." })
				if (change._tag === "Snooze" && change.until <= (yield* now)) return yield* new MailRefused({ reason: "Pick a time in the future." })
				const before = s.threads.filter((t) => ids.includes(t.id))
				if (before.length === 0) return yield* new MailRefused({ reason: "Those conversations are gone." })
				yield* Ref.set(state, { ...s, threads: s.threads.map((t) => (ids.includes(t.id) ? applied(t, change) : t)) })
				return yield* remember(before, change, s.blocked)
			})),
			undo: (receipt) => roundTrip(Effect.gen(function* () {
				const entry = (yield* Ref.get(journal)).get(receipt)
				if (entry === undefined) return yield* new MailRefused({ reason: "That’s too old to undo." })
				const back = new Map(entry.before.map((t) => [t.id, t]))
				// put back where each conversation was, and keep any message that arrived since
				yield* Ref.update(state, (s) => ({
					...s,
					blocked: entry.blocked,
					threads: s.threads.map((t) => {
						const old = back.get(t.id)
						if (old === undefined) return t
						const unread = new Map(old.messages.map((m) => [m.id, m.unread]))
						return { ...t, inbox: old.inbox, spam: old.spam, trash: old.trash, starred: old.starred, labels: old.labels, snoozedUntil: old.snoozedUntil,
							messages: t.messages.map((m) => ({ ...m, unread: unread.get(m.id) ?? m.unread })) }
					}),
				}))
				yield* Ref.update(journal, (j) => new Map([...j].filter(([id]) => id !== receipt)))
			})),
			markRead: (id) => roundTrip(edit(id, (t) => ({ ...t, messages: t.messages.map((m) => (m.unread ? { ...m, unread: false } : m)) }))),
			respond: (message, response) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const t = s.threads.find((x) => x.messages.some((m) => m.id === message && m.invite !== null))
				if (t === undefined) return yield* new MailNotFound({ id: message })
				yield* edit(t.id, (x) => ({ ...x, messages: x.messages.map((m) => (m.id === message && m.invite !== null ? { ...m, invite: { ...m.invite, response } } : m)) }))
			})),
			unsubscribe: (thread) => roundTrip(Effect.gen(function* () {
				const t = yield* find(thread)
				if (t.list === null) return
				const name = t.list.name
				yield* Ref.update(state, (s) => ({ ...s, threads: s.threads.map((x) => (x.list?.name === name ? { ...x, list: { name, unsubscribed: true } } : x)) }))
			})),
			block: (email) => roundTrip(Effect.gen(function* () {
				const address = email.toLowerCase()
				if (address === me.email) return yield* new MailRefused({ reason: "You can’t block yourself." })
				const s = yield* Ref.get(state)
				const before = s.threads.filter((t) => t.messages.some((m) => m.from.email.toLowerCase() === address))
				yield* Ref.set(state, { ...s, blocked: [...new Set([...s.blocked, address])], threads: s.threads.map((t) => (before.includes(t) ? { ...t, spam: true } : t)) })
				return yield* remember(before, { _tag: "Spam" }, s.blocked)
			})),
			drafts: read(Effect.map(Ref.get(state), (s) => [...s.drafts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))),
			saveDraft: (draft) => roundTrip(Effect.gen(function* () {
				const saved = { ...draft, updatedAt: yield* now }
				yield* Ref.update(state, (s) => ({ ...s, drafts: s.drafts.some((d) => d.id === draft.id) ? s.drafts.map((d) => (d.id === draft.id ? saved : d)) : [saved, ...s.drafts] }))
				return saved
			})),
			deleteDraft: (id) => roundTrip(Ref.update(state, (s) => ({ ...s, drafts: s.drafts.filter((d) => d.id !== id) }))),
			outbox: read(Effect.andThen(deliver, Effect.map(Ref.get(state), (s) => [...s.outbox].sort((a, b) => a.at.localeCompare(b.at))))),
			send: (draft, at) => roundTrip(Effect.gen(function* () {
				const everyone = [...draft.to, ...draft.cc, ...draft.bcc]
				if (everyone.length === 0) return yield* new MailRefused({ reason: "Add at least one recipient." })
				const bad = everyone.find((a) => !validEmail(a.email))
				if (bad !== undefined) return yield* new MailRefused({ reason: `“${bad.email}” isn’t an email address.` })
				const size = draft.attachments.reduce((sum, a) => sum + a.size, 0)
				if (size > MAX_MESSAGE_BYTES) return yield* new MailRefused({ reason: "Attachments are over 25 MB. Remove some, or share a link instead." })
				const current = yield* now
				if (at !== null && at <= current) return yield* new MailRefused({ reason: "Pick a time in the future." })
				const outgoing: Outgoing = { id: draft.id, draft, at: at ?? new Date(Date.parse(current) + UNDO_SEND_MS).toISOString() }
				yield* Ref.update(state, (s) => ({ ...s, drafts: s.drafts.filter((d) => d.id !== draft.id), outbox: [...s.outbox.filter((o) => o.id !== draft.id), outgoing] }))
				return outgoing
			})),
			cancelSend: (id) => roundTrip(Effect.gen(function* () {
				yield* deliver
				const s = yield* Ref.get(state)
				const outgoing = s.outbox.find((o) => o.id === id)
				// gone from the outbox: back in the drafts if a cancel got there first, else out
				if (outgoing === undefined) return yield* new MailRefused({ reason: s.drafts.some((d) => d.id === id) ? "It’s already back in your drafts." : "It’s already sent." })
				const draft = { ...outgoing.draft, updatedAt: yield* now }
				yield* Ref.set(state, { ...s, outbox: s.outbox.filter((o) => o.id !== id), drafts: [draft, ...s.drafts.filter((d) => d.id !== id)] })
				return draft
			})),
			settings: read(Effect.map(Ref.get(state), (s) => s.settings)),
			saveSettings: (settings) => roundTrip(Effect.gen(function* () {
				if (settings.signatures.some((x) => x.name.trim() === "")) return yield* new MailRefused({ reason: "Every signature needs a name." })
				if (settings.filters.some((f) => f.query.trim() === "")) return yield* new MailRefused({ reason: "A filter needs a search to match." })
				if (settings.filters.some((f) => f.action === "label" && f.label === null)) return yield* new MailRefused({ reason: "Pick the label the filter applies." })
				const v = settings.vacation
				if (v.on && v.end !== null && v.end < v.start) return yield* new MailRefused({ reason: "The last day is before the first day." })
				if (v.on && v.body.trim() === "") return yield* new MailRefused({ reason: "Write the reply people get while you’re away." })
				yield* Ref.update(state, (s) => ({ ...s, settings }))
				return settings
			})),
		})
	}))
}

const uniqueBy = (list: ReadonlyArray<Address>) => {
	const seen = new Set<string>()
	return list.filter((a) => {
		const key = a.email.toLowerCase()
		if (seen.has(key)) return false
		seen.add(key)
		return true
	})
}

/** One conversation as a list row. */
export const summarize = (t: Thread, now: string): ThreadSummary => {
	const last = t.messages[t.messages.length - 1]!
	return {
		id: t.id,
		subject: t.subject,
		snippet: snippetOf(last.body).slice(0, 200),
		at: last.at,
		senders: uniqueBy(t.messages.map((m) => m.from)),
		recipients: uniqueBy(t.messages.flatMap((m) => [...m.to, ...m.cc])),
		count: t.messages.length,
		// a snooze that ran out comes back unread
		unread: t.messages.some((m) => m.unread) || (snoozeOver(t, now) && !t.inbox),
		starred: t.starred,
		kind: t.kind,
		labels: t.labels,
		attachments: t.messages.some((m) => m.attachments.length > 0),
		inbox: t.inbox,
		spam: t.spam,
		trash: t.trash,
		snoozedUntil: t.snoozedUntil,
		sent: t.messages.some((m) => isMe(m.from)),
		last: { id: last.id, from: last.from, to: last.to, cc: last.cc, at: last.at, body: last.body },
		text: t.messages.map((m) => `${m.from.name} ${m.from.email} ${snippetOf(m.body)} ${m.attachments.map((a) => a.name).join(" ")}`).join(" ").toLowerCase(),
	}
}

const contactsOf = (s: MailState): ReadonlyArray<Contact> => {
	const scores = new Map<string, Contact>()
	const add = (a: Address, weight: number) => {
		if (isMe(a) || a.email === "") return
		const key = a.email.toLowerCase()
		const known = scores.get(key)
		scores.set(key, { name: known?.name || a.name, email: a.email, score: (known?.score ?? 0) + weight })
	}
	for (const a of sampleContacts) add(a, 1)
	for (const t of s.threads) {
		if (t.kind !== "person") continue
		for (const m of t.messages) {
			if (isMe(m.from)) for (const a of [...m.to, ...m.cc]) add(a, 3)
			else add(m.from, 1)
		}
	}
	return [...scores.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
}

/** The implementation the app runs. Swap in your backend's Layer here. */
export const MailLive = Mail.sample
