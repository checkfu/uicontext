import { Context, Duration, Effect, Layer, Ref, Schema, Stream } from "effect"
import type { Actor } from "../../../domain/Actor.ts"
import { isIsoDate } from "../../../dates/DateMath.ts"
import { read, roundTrip, sampleTime, type Unreachable } from "../../shared/sample.ts"
import {
	type Article,
	ArticleStatus,
	type Customer,
	type CustomerDetail,
	firstName,
	groups,
	HelpdeskNotFound,
	HelpdeskRefused,
	isActive,
	type Macro,
	me,
	type NewPost,
	type Org,
	type OrgDetail,
	type Post,
	Priority,
	priorityLabel,
	type Settings,
	type SlaPolicy,
	slaOf,
	Status,
	statusLabel,
	type Suggestion,
	team,
	type Ticket,
	type TicketDetail,
	type TicketEdit,
	type TicketFact,
	unfilled,
	type Viewer,
} from "../domain/Helpdesk.ts"
import { type DeskState, emptyState, seedState, type StoredTicket, worstState } from "./seed.ts"
import { sampleClock } from "../../shared/clock.ts"

// Every read and write the helpdesk makes goes through this service. Queries and Commands capture
// it; no page names it. To use your backend, implement `Helpdesk` (over HTTP, a sync engine, a
// database client) and point `HelpdeskLive` at your Layer. The backend knows who is signed in, so
// writes don't say who made them; the sample service writes as `me`.

/** Which sample the in-memory service starts from; tests provide `Layer.succeed(HelpdeskFixture, "worst")`. */
export const HelpdeskFixture: Context.Reference<"sample" | "worst" | "empty"> = Context.Reference<"sample" | "worst" | "empty">("helpdesk/HelpdeskFixture", {
	defaultValue: () => "sample",
})

/** A settings change, as the settings page asks for it. */
export const SettingsChange = Schema.Union([
	Schema.TaggedStruct("SetSla", { priority: Priority, firstReply: Schema.Number, nextReply: Schema.Number, resolution: Schema.Number }),
	Schema.TaggedStruct("SaveMacro", { id: Schema.NullOr(Schema.String), name: Schema.String, body: Schema.String, status: Schema.NullOr(Status), tags: Schema.Array(Schema.String) }),
	Schema.TaggedStruct("DeleteMacro", { id: Schema.String }),
	Schema.TaggedStruct("SetChannel", { id: Schema.String, on: Schema.Boolean }),
	Schema.TaggedStruct("Invite", { email: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("SetRole", { person: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("RemoveMember", { person: Schema.String }),
	Schema.TaggedStruct("RevokeInvitation", { id: Schema.String }),
])
export type SettingsChange = typeof SettingsChange.Type

export interface ArticleDraft {
	readonly id: string
	readonly title: string
	readonly section: string
	readonly body: string
	readonly status: typeof ArticleStatus.Type
}

export class Helpdesk extends Context.Service<Helpdesk, {
	/** every ticket, with its SLA clock worked out from the policy */
	readonly tickets: Effect.Effect<ReadonlyArray<Ticket>, Unreachable>
	readonly ticket: (id: string) => Effect.Effect<TicketDetail, HelpdeskNotFound | Unreachable>
	/** changes one field: status, priority, assignee, group, tags, due or subject */
	readonly update: (edit: TicketEdit) => Effect.Effect<void, HelpdeskRefused | HelpdeskNotFound>
	/** an Undo: puts back the status and owner a ticket had, New included */
	readonly restore: (id: string, before: { readonly status: Status; readonly assignee: string | null }) => Effect.Effect<void, HelpdeskNotFound>
	/** a public reply or an internal note, with the status and tags it sets */
	readonly post: (post: NewPost) => Effect.Effect<Post, HelpdeskRefused | HelpdeskNotFound>
	/** moves one ticket's conversation into another and closes it */
	readonly merge: (from: string, into: string) => Effect.Effect<void, HelpdeskRefused | HelpdeskNotFound>
	/** takes a merge back: the conversation returns and the ticket reopens as it was */
	readonly unmerge: (from: string) => Effect.Effect<void, HelpdeskRefused | HelpdeskNotFound>
	/** teammates on a ticket, as they come and go */
	readonly presence: (ticket: string) => Stream.Stream<ReadonlyArray<Viewer>>
	readonly customers: Effect.Effect<ReadonlyArray<Customer>, Unreachable>
	readonly customer: (id: string) => Effect.Effect<CustomerDetail, HelpdeskNotFound | Unreachable>
	readonly orgs: Effect.Effect<ReadonlyArray<Org>, Unreachable>
	readonly org: (id: string) => Effect.Effect<OrgDetail, HelpdeskNotFound | Unreachable>
	readonly articles: Effect.Effect<ReadonlyArray<Article>, Unreachable>
	readonly article: (id: string) => Effect.Effect<Article, HelpdeskNotFound | Unreachable>
	readonly createArticle: (section: string) => Effect.Effect<Article>
	readonly saveArticle: (draft: ArticleDraft) => Effect.Effect<Article, HelpdeskRefused | HelpdeskNotFound>
	readonly settings: Effect.Effect<Settings, Unreachable>
	readonly changeSettings: (change: SettingsChange) => Effect.Effect<void, HelpdeskRefused>
	/** every ticket reduced to what reports count, older history included */
	readonly facts: Effect.Effect<ReadonlyArray<TicketFact>, Unreachable>
}>()("helpdesk/Helpdesk") {
	/**
	 * An in-memory desk with a short delay on every call. It enforces what a backend would: a merged
	 * ticket can't change, a ticket can't go back to New, a reply needs words and every variable
	 * filled, and solving an unowned ticket gives it to whoever solved it. `HelpdeskFixture`, or in
	 * development `?fixture=worst` or `?fixture=empty` in the page's URL, starts from the stress case
	 * or an empty desk instead.
	 */
	static readonly sample = Layer.effect(Helpdesk, Effect.gen(function* () {
		const shift = yield* sampleTime
		const fixture = wantsFixture() ?? (yield* Effect.service(HelpdeskFixture))
		const state = yield* Ref.make<DeskState & { readonly merges: ReadonlyArray<Merge> }>({
			...(fixture === "worst" ? worstState(shift) : fixture === "empty" ? emptyState() : seedState(shift)),
			merges: [],
		})
		const ids = yield* Ref.make(0)
		const now = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
		const freshId = (prefix: string) => Effect.map(Ref.updateAndGet(ids, (n) => n + 1), (n) => `${prefix}-${n}`)
		const get = Ref.get(state)
		const meActor: Actor = { id: me.id, name: me.name, kind: "person" }

		const view = (s: DeskState, t: StoredTicket): Ticket => {
			const posts = s.posts.filter((p) => p.ticket === t.id)
			const shown = posts.filter((p) => p.kind !== "note")
			const newest = shown.at(-1) ?? posts.at(-1)
			const times = [t.createdAt, ...posts.map((p) => p.at), ...s.events.filter((e) => e.ticket === t.id).map((e) => e.at)]
			const ticket = { ...t, preview: previewOf(newest?.body ?? ""), messages: shown.length, updatedAt: times.reduce((a, b) => (b > a ? b : a)) }
			return { ...ticket, sla: slaOf(ticket, s.settings.slas) }
		}
		const find = (s: DeskState, id: string) => {
			const ticket = s.tickets.find((t) => t.id === id)
			return ticket === undefined ? Effect.fail(new HelpdeskNotFound({ kind: "ticket", id })) : Effect.succeed(ticket)
		}
		const replace = (ticket: StoredTicket) => Ref.update(state, (s) => ({ ...s, tickets: s.tickets.map((t) => (t.id === ticket.id ? ticket : t)) }))
		const log = (ticket: string, entry: Omit<DeskState["events"][number], "id" | "at" | "ticket" | "actor"> & { readonly actor?: Actor }) => Effect.gen(function* () {
			const event = { ticket, id: yield* freshId("event"), at: yield* now, actor: entry.actor ?? meActor, ...entry }
			yield* Ref.update(state, (s) => ({ ...s, events: [...s.events, event] }))
		})
		/** a status change, with what it starts and stops: the survey on solve, the owner if none */
		const setStatus = (ticket: StoredTicket, status: Status, at: string): StoredTicket => ({
			...ticket,
			status,
			assignee: status === "solved" && ticket.assignee === null ? me.id : ticket.assignee,
			solvedAt: status === "solved" ? at : null,
			satisfaction: status === "solved" ? { rating: null, comment: "", at } : ticket.status === "solved" ? null : ticket.satisfaction,
		})

		const update = ({ id, key, value }: TicketEdit) => Effect.gen(function* () {
			const s = yield* get
			const ticket = yield* find(s, id)
			if (ticket.mergedInto !== null) return yield* new HelpdeskRefused({ reason: `#${id} was merged into #${ticket.mergedInto}. Change that ticket instead.` })
			const at = yield* now
			switch (key) {
				case "status": {
					if (!Schema.is(Status)(value)) return yield* new HelpdeskRefused({ reason: `${String(value)} isn’t a status.` })
					if (value === ticket.status) return
					if (value === "new") return yield* new HelpdeskRefused({ reason: "A ticket can’t go back to New. Set it to Open instead." })
					yield* replace(setStatus(ticket, value, at))
					yield* log(id, { action: "changed the status", from: { label: statusLabel(ticket.status) }, to: { label: statusLabel(value) } })
					if (value === "solved" && ticket.assignee === null) yield* log(id, { action: "took the ticket" })
					return
				}
				case "priority": {
					if (!Schema.is(Priority)(value)) return yield* new HelpdeskRefused({ reason: `${String(value)} isn’t a priority.` })
					if (value === ticket.priority) return
					yield* replace({ ...ticket, priority: value })
					return yield* log(id, { action: "changed the priority", from: { label: priorityLabel(ticket.priority) }, to: { label: priorityLabel(value) } })
				}
				case "assignee": {
					const agent = value === null ? null : team.find((t) => t.id === value)
					if (agent === undefined) return yield* new HelpdeskRefused({ reason: "That person isn’t on the team." })
					if ((agent?.id ?? null) === ticket.assignee) return
					// taking a new ticket opens it
					yield* replace({ ...ticket, assignee: agent?.id ?? null, status: ticket.status === "new" && agent !== null ? "open" : ticket.status })
					return yield* log(id, agent === null
						? { action: "unassigned the ticket" }
						: { action: "assigned the ticket", to: { label: agent.name, glyph: { _tag: "Person", id: agent.id, name: agent.name, agent: false } } })
				}
				case "group": {
					const group = value === null ? null : groups.find((g) => g.id === value)
					if (group === undefined) return yield* new HelpdeskRefused({ reason: "That group doesn’t exist." })
					yield* replace({ ...ticket, group: group?.id ?? null })
					return yield* log(id, { action: "moved the ticket to", to: { label: group?.name ?? "No group" } })
				}
				case "tags": {
					const tags = [...new Set((Array.isArray(value) ? value : []).map((t) => t.trim().toLowerCase().replace(/\s+/gu, "-")).filter((t) => t !== ""))]
					yield* replace({ ...ticket, tags })
					const added = tags.filter((t) => !ticket.tags.includes(t))
					const removed = ticket.tags.filter((t) => !tags.includes(t))
					if (added.length > 0) yield* log(id, { action: `tagged it ${added.join(", ")}` })
					if (removed.length > 0) yield* log(id, { action: `removed the tag ${removed.join(", ")}` })
					return
				}
				case "due": {
					if (value !== null && (typeof value !== "string" || !isIsoDate(value.slice(0, 10)))) return yield* new HelpdeskRefused({ reason: "A due date is a day, such as 2026-12-04." })
					yield* replace({ ...ticket, due: value === null ? null : value.slice(0, 10) })
					return yield* log(id, { action: value === null ? "cleared the due date" : "set the due date", ...(value === null ? {} : { to: { label: value.slice(0, 10) } }) })
				}
				case "subject": {
					const subject = String(value ?? "").trim()
					if (subject === "") return yield* new HelpdeskRefused({ reason: "A ticket needs a subject." })
					yield* replace({ ...ticket, subject })
					return yield* log(id, { action: "renamed the ticket" })
				}
				default:
					return yield* new HelpdeskRefused({ reason: `A ticket’s ${key} can’t be changed here.` })
			}
		})

		const suggestionFor = (s: DeskState, ticket: StoredTicket, requester: Customer): Suggestion | null => {
			if (!isActive(ticket.status)) return null
			const shown = s.posts.filter((p) => p.ticket === ticket.id && p.kind !== "note")
			if (shown.at(-1)?.kind !== "customer") return null
			// an answer fits when the ticket carries every tag it was written for
			const answer = answers.find((a) => a.tags.every((tag) => ticket.tags.includes(tag)))
			if (answer === undefined) return null
			const sources = answer.articles.flatMap((id) => {
				const article = s.articles.find((a) => a.id === id && a.status === "published")
				return article === undefined ? [] : [{ id: article.id, title: article.title }]
			})
			if (sources.length === 0) return null
			// written for whoever sends it: the sample signs as the signed-in agent
			return {
				body: `Hi ${firstName(requester.name)},\n\n${answer.text}\n\n${firstName(me.name)}`,
				sources,
				reason: `Written from ${sources.length === 1 ? "one help article" : `${sources.length} help articles`} and ${firstName(requester.name)}’s last message.`,
			}
		}

		return Helpdesk.of({
			tickets: read(Effect.map(get, (s) => s.tickets.map((t) => view(s, t)))),
			ticket: (id) => read(Effect.gen(function* () {
				const s = yield* get
				const stored = yield* find(s, id)
				const requester = s.customers.find((c) => c.id === stored.requester)
				if (requester === undefined) return yield* new HelpdeskNotFound({ kind: "customer", id: stored.requester })
				const others = s.tickets.filter((t) => t.id !== id && t.requester === stored.requester)
				const near = (t: StoredTicket) => Math.abs(Date.parse(t.createdAt) - Date.parse(stored.createdAt)) < 24 * 3_600_000
				const twin = stored.status !== "solved" && stored.mergedInto === null
					? others.find((t) => t.status !== "solved" && t.mergedInto === null && near(t) && t.tags.some((tag) => stored.tags.includes(tag) && !generic.has(tag)))
					: undefined
				const shared = twin?.tags.find((tag) => stored.tags.includes(tag) && !generic.has(tag))
				return {
					ticket: view(s, stored),
					posts: s.posts.filter((p) => p.ticket === id),
					requester,
					org: s.orgs.find((o) => o.id === requester.org) ?? null,
					history: others.map((t) => view(s, t)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
					events: s.events.filter((e) => e.ticket === id).map(({ ticket: _, ...entry }) => entry),
					suggestion: suggestionFor(s, stored, requester),
					duplicate: twin === undefined ? null : { id: twin.id, subject: twin.subject, reason: `Same requester, about ${shared ?? "the same thing"}, ${twin.createdAt < stored.createdAt ? "opened earlier" : "opened later"} the same day.` },
				}
			})),
			update: (edit) => roundTrip(update(edit)),
			restore: (id, before) => roundTrip(Effect.gen(function* () {
				const ticket = yield* find(yield* get, id)
				if (ticket.status === before.status && ticket.assignee === before.assignee) return
				yield* replace({
					...ticket, status: before.status, assignee: before.assignee,
					solvedAt: before.status === "solved" ? ticket.solvedAt : null,
					satisfaction: before.status === "solved" ? ticket.satisfaction : null,
				})
				yield* log(id, { action: "undid the change", from: { label: statusLabel(ticket.status) }, to: { label: statusLabel(before.status) } })
			})),
			post: (draft) => roundTrip(Effect.gen(function* () {
				const s = yield* get
				const ticket = yield* find(s, draft.ticket)
				if (ticket.mergedInto !== null) return yield* new HelpdeskRefused({ reason: `#${ticket.id} was merged into #${ticket.mergedInto}. Reply there instead.` })
				const body = draft.body.trim()
				if (body === "" && draft.attachments.length === 0) return yield* new HelpdeskRefused({ reason: draft.kind === "reply" ? "Write a reply before sending." : "Write the note before adding it." })
				const left = unfilled(body)
				if (draft.kind === "reply" && left.length > 0) return yield* new HelpdeskRefused({ reason: `Fill in ${left[0]} before sending: the customer would see it as written.` })
				if (draft.status === "new") return yield* new HelpdeskRefused({ reason: "A ticket can’t go back to New." })
				const at = yield* now
				const post: Post = { id: yield* freshId(`${ticket.id}-post`), ticket: ticket.id, kind: draft.kind, actor: meActor, body, at, attachments: draft.attachments, via: null, mergedFrom: null }
				const reply = draft.kind === "reply"
				let next: StoredTicket = {
					...ticket,
					tags: [...new Set([...ticket.tags, ...draft.tags])],
					// a public reply answers the customer and takes an unowned ticket
					...(reply ? { firstReplyAt: ticket.firstReplyAt ?? at, awaitingSince: null, assignee: ticket.assignee ?? me.id, status: ticket.status === "new" ? "open" as const : ticket.status } : {}),
				}
				if (draft.status !== null && draft.status !== next.status) next = setStatus(next, draft.status, at)
				yield* Ref.update(state, (st) => ({ ...st, posts: [...st.posts, post], tickets: st.tickets.map((t) => (t.id === ticket.id ? next : t)) }))
				if (next.status !== ticket.status) yield* log(ticket.id, { action: "changed the status", from: { label: statusLabel(ticket.status) }, to: { label: statusLabel(next.status) } })
				return post
			})),
			merge: (from, into) => roundTrip(Effect.gen(function* () {
				if (from === into) return yield* new HelpdeskRefused({ reason: "Pick a different ticket to merge into." })
				const s = yield* get
				const source = yield* find(s, from)
				const target = yield* find(s, into)
				if (source.mergedInto !== null) return yield* new HelpdeskRefused({ reason: `#${from} is already merged into #${source.mergedInto}.` })
				if (target.mergedInto !== null) return yield* new HelpdeskRefused({ reason: `#${into} was merged into #${target.mergedInto}. Merge into that one.` })
				const at = yield* now
				const moved = s.posts.filter((p) => p.ticket === from).map((p) => ({ ...p, ticket: into, mergedFrom: from }))
				const note: Post = { id: yield* freshId(`${from}-merge`), ticket: into, kind: "note", actor: meActor, body: `Merged **#${from}** (“${source.subject}”) into this ticket.`, at, attachments: [], via: null, mergedFrom: null }
				yield* Ref.update(state, (st) => ({
					...st,
					merges: [...(st as typeof s).merges, { from, into, status: source.status, assignee: source.assignee, solvedAt: source.solvedAt, note: note.id }],
					posts: [...st.posts.filter((p) => p.ticket !== from), ...moved, note],
					tickets: st.tickets.map((t) => (t.id === from ? { ...t, status: "solved" as const, mergedInto: into, solvedAt: at }
						: t.id === into ? { ...t, tags: [...new Set([...t.tags, ...source.tags])], awaitingSince: t.awaitingSince ?? source.awaitingSince } : t)),
				}))
				yield* log(from, { action: `merged it into #${into}` })
				yield* log(into, { action: `merged #${from} into it` })
			})),
			unmerge: (from) => roundTrip(Effect.gen(function* () {
				const s = yield* get
				const merge = s.merges.findLast((m) => m.from === from)
				const source = yield* find(s, from)
				if (merge === undefined || source.mergedInto === null) return yield* new HelpdeskRefused({ reason: `#${from} isn’t merged.` })
				yield* Ref.update(state, (st) => ({
					...st,
					merges: st.merges.filter((m) => m !== merge),
					posts: st.posts.filter((p) => p.id !== merge.note).map((p) => (p.mergedFrom === from && p.ticket === merge.into ? { ...p, ticket: from, mergedFrom: null } : p)),
					tickets: st.tickets.map((t) => (t.id === from ? { ...t, status: merge.status, assignee: merge.assignee, solvedAt: merge.solvedAt, mergedInto: null } : t)),
				}))
				yield* log(from, { action: `took it back out of #${merge.into}` })
			})),
			presence: (ticket) => Stream.unwrap(Effect.map(get, (s) => {
				const here = s.viewers.filter((v) => v.ticket === ticket).map((v) => team.find((t) => t.id === v.agent)).filter((t) => t !== undefined)
				if (here.length === 0) return Stream.succeed<ReadonlyArray<Viewer>>([])
				const replying = here.map((t) => ({ id: t.id, name: t.name, doing: "replying" as const }))
				// the teammate writes for a while, stops, and later moves on
				return Stream.succeed<ReadonlyArray<Viewer>>(replying).pipe(
					Stream.concat(Stream.fromEffect(Effect.as(Effect.sleep(Duration.seconds(40)), replying.map((v): Viewer => ({ ...v, doing: "viewing" }))))),
					Stream.concat(Stream.fromEffect(Effect.as(Effect.sleep(Duration.seconds(50)), [] as ReadonlyArray<Viewer>))),
				)
			})),
			customers: read(Effect.map(get, (s) => s.customers)),
			customer: (id) => read(Effect.gen(function* () {
				const s = yield* get
				const customer = s.customers.find((c) => c.id === id)
				if (customer === undefined) return yield* new HelpdeskNotFound({ kind: "customer", id })
				return {
					customer,
					org: s.orgs.find((o) => o.id === customer.org) ?? null,
					tickets: s.tickets.filter((t) => t.requester === id).map((t) => view(s, t)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
				}
			})),
			orgs: read(Effect.map(get, (s) => s.orgs)),
			org: (id) => read(Effect.gen(function* () {
				const s = yield* get
				const org = s.orgs.find((o) => o.id === id)
				if (org === undefined) return yield* new HelpdeskNotFound({ kind: "org", id })
				const people = s.customers.filter((c) => c.org === id)
				return {
					org, people,
					tickets: s.tickets.filter((t) => people.some((p) => p.id === t.requester)).map((t) => view(s, t)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
				}
			})),
			articles: read(Effect.map(get, (s) => s.articles)),
			article: (id) => read(Effect.flatMap(get, (s) => {
				const article = s.articles.find((a) => a.id === id)
				return article === undefined ? Effect.fail(new HelpdeskNotFound({ kind: "article", id })) : Effect.succeed(article)
			})),
			createArticle: (section) => roundTrip(Effect.gen(function* () {
				const article: Article = { id: yield* freshId("article"), title: "", section, body: "", status: "draft", updatedAt: yield* now, author: me.id, views: 0, helpful: null }
				yield* Ref.update(state, (s) => ({ ...s, articles: [article, ...s.articles] }))
				return article
			})),
			saveArticle: (draft) => roundTrip(Effect.gen(function* () {
				const s = yield* get
				const article = s.articles.find((a) => a.id === draft.id)
				if (article === undefined) return yield* new HelpdeskNotFound({ kind: "article", id: draft.id })
				if (draft.status === "published" && draft.title.trim() === "") return yield* new HelpdeskRefused({ reason: "Give the article a title before publishing it." })
				if (draft.status === "published" && draft.body.trim() === "") return yield* new HelpdeskRefused({ reason: "Write the article before publishing it." })
				const saved: Article = { ...article, title: draft.title.trim(), section: draft.section, body: draft.body, status: draft.status, updatedAt: yield* now }
				yield* Ref.update(state, (st) => ({ ...st, articles: st.articles.map((a) => (a.id === saved.id ? saved : a)) }))
				return saved
			})),
			settings: read(Effect.map(get, (s) => s.settings)),
			changeSettings: (change) => roundTrip(Effect.gen(function* () {
				const s = yield* get
				const settings = s.settings
				const set = (next: Settings) => Ref.update(state, (st) => ({ ...st, settings: next }))
				switch (change._tag) {
					case "SetSla": {
						const { priority, firstReply, nextReply, resolution } = change
						if (![firstReply, nextReply, resolution].every((n) => Number.isInteger(n) && n > 0)) return yield* new HelpdeskRefused({ reason: "Targets are whole minutes, more than zero." })
						if (firstReply > resolution) return yield* new HelpdeskRefused({ reason: "The first reply target can’t be longer than the resolution target." })
						const policy: SlaPolicy = { priority, firstReply, nextReply, resolution }
						return yield* set({ ...settings, slas: settings.slas.map((p) => (p.priority === priority ? policy : p)) })
					}
					case "SaveMacro": {
						const name = change.name.trim()
						if (name === "") return yield* new HelpdeskRefused({ reason: "Give the macro a name." })
						if (change.body.trim() === "") return yield* new HelpdeskRefused({ reason: "Write the reply the macro inserts." })
						const unknown = [...change.body.matchAll(/\{\{\s*([a-z_.]+)\s*\}\}/gu)].map((m) => m[1]!).find((v) => !knownVariables.has(v))
						if (unknown !== undefined) return yield* new HelpdeskRefused({ reason: `{{${unknown}}} isn’t a variable. Pick one from the list.` })
						if (settings.macros.some((m) => m.name.toLowerCase() === name.toLowerCase() && m.id !== change.id)) return yield* new HelpdeskRefused({ reason: `There’s already a macro called ${name}.` })
						const macro: Macro = { id: change.id ?? (yield* freshId("macro")), name, body: change.body, status: change.status, tags: change.tags }
						return yield* set({ ...settings, macros: change.id === null ? [...settings.macros, macro] : settings.macros.map((m) => (m.id === change.id ? macro : m)) })
					}
					case "DeleteMacro":
						return yield* set({ ...settings, macros: settings.macros.filter((m) => m.id !== change.id) })
					case "SetChannel": {
						if (!change.on && settings.channels.filter((c) => c.on).length === 1 && settings.channels.find((c) => c.id === change.id)?.on === true) {
							return yield* new HelpdeskRefused({ reason: "Keep at least one channel on, or customers can’t reach you." })
						}
						return yield* set({ ...settings, channels: settings.channels.map((c) => (c.id === change.id ? { ...c, on: change.on } : c)) })
					}
					case "Invite": {
						const email = change.email.trim().toLowerCase()
						if (!/^\S+@\S+\.\S+$/u.test(email)) return yield* new HelpdeskRefused({ reason: "That doesn’t look like an email address." })
						if (settings.team.some((t) => t.email === email) || settings.invitations.some((i) => i.email === email)) return yield* new HelpdeskRefused({ reason: `${email} is already on the team or invited.` })
						return yield* set({ ...settings, invitations: [...settings.invitations, { id: yield* freshId("inv"), email, role: change.role }] })
					}
					case "SetRole": {
						if (change.person === me.id && change.role !== "admin") return yield* new HelpdeskRefused({ reason: "You can’t remove your own admin role. Ask another admin." })
						return yield* set({ ...settings, team: settings.team.map((t) => (t.id === change.person ? { ...t, role: change.role === "admin" ? "admin" as const : "agent" as const } : t)) })
					}
					case "RemoveMember": {
						if (change.person === me.id) return yield* new HelpdeskRefused({ reason: "You can’t remove yourself." })
						const open = s.tickets.filter((t) => t.assignee === change.person && t.status !== "solved").length
						if (open > 0) return yield* new HelpdeskRefused({ reason: `Reassign their ${open} open ${open === 1 ? "ticket" : "tickets"} first.` })
						return yield* set({ ...settings, team: settings.team.filter((t) => t.id !== change.person) })
					}
					case "RevokeInvitation":
						return yield* set({ ...settings, invitations: settings.invitations.filter((i) => i.id !== change.id) })
				}
			})),
			facts: read(Effect.map(get, (s) => [
				...s.facts,
				...s.tickets.filter((t) => t.mergedInto === null).map((t) => ({
					createdAt: t.createdAt, channel: t.channel, solvedAt: t.solvedAt, rating: t.satisfaction?.rating ?? null,
					firstReply: t.firstReplyAt === null ? null : Math.round((Date.parse(t.firstReplyAt) - Date.parse(t.createdAt)) / 60_000),
				})),
			])),
		})
	}))
}

interface Merge {
	readonly from: string
	readonly into: string
	readonly status: Status
	readonly assignee: string | null
	readonly solvedAt: string | null
	readonly note: string
}

/** Tags too broad to call two tickets the same question. */
const generic = new Set(["billing", "how-to", "bug", "account", "escalated"])
const knownVariables = new Set(["customer.first_name", "customer.name", "org.name", "agent.first_name", "ticket.id"])

/** A message's first words, without its Markdown. */
const previewOf = (body: string) => {
	const text = body.replace(/\[([^\]]+)\]\([^)]+\)/gu, "$1").replace(/[*_`#>]/gu, "").replace(/\s+/gu, " ").trim()
	return text.length > 160 ? `${text.slice(0, 159).trimEnd()}…` : text
}

/** What the sample assistant drafts, by the tags a ticket carries, and the articles it read. */
const answers: ReadonlyArray<{ readonly tags: ReadonlyArray<string>; readonly articles: ReadonlyArray<string>; readonly text: string }> = [
	{ tags: ["payments", "outage"], articles: ["a6", "a5"], text: "I’m sorry, I know a full day of classes is the worst time for this. I’m checking your payout account and card settings now. While I do, your front desk can keep taking card payments in person from the app’s checkout, and I’ll write again within the hour with what I find." },
	{ tags: ["billing", "refund"], articles: ["a1"], text: "I’m sorry about the double charge. I can see both invoices, and I’ll refund the duplicate to the original card today. It shows on your statement in 5 to 10 business days, and I’ll send the refund receipt for your finance team." },
	{ tags: ["seats", "upgrade"], articles: ["a2"], text: "Congratulations on the new coaches. I can schedule the six seats to start on January 1, so nothing changes on your December invoice. At 28 seats you also qualify for volume pricing; I’ll send the numbers in a separate email." },
	{ tags: ["reminders", "time-zones"], articles: ["a3"], text: "Thanks for flagging this. Reminders use each location’s time zone, and Arizona doesn’t change its clocks, so a location set to Mountain time sends them an hour early in winter. Setting the location’s zone to Arizona under **Settings → Locations → Time zone** fixes the next reminders. I’m happy to change it for you if you’d like." },
	{ tags: ["2fa"], articles: ["a7"], text: "I can help you get back in. For your security, please reply from the account’s email address with the last four digits of the card on file, and I’ll reset two-step verification right away." },
	{ tags: ["calendar-sync"], articles: ["a4"], text: "“Access denied” on reconnect usually means an admin has to allow Fernhill for that one account in your calendar service’s admin settings. Once that’s done, Dr. Liu can reconnect under **Settings → Integrations → Calendar** and keeps her existing events." },
	{ tags: ["payouts"], articles: ["a5"], text: "Thanks for confirming the new account. I’ve resent the payout; it leaves today and usually arrives the next business day. I’ll check that it lands." },
	{ tags: ["permissions", "privacy"], articles: ["a14"], text: "The setting is saved, but the app keeps a copy of the report until the person signs out. If she signs out and back in, the report disappears for her. Let me know if it doesn’t." },
	{ tags: ["reminders", "rescheduling"], articles: ["a10"], text: "Thanks for letting us know. Reschedule links expire when the appointment’s service changes after booking. I’m checking the reminders sent this morning and will send working links to anyone affected." },
	{ tags: ["import"], articles: ["a9"], text: "Thanks for the file. The row the import stopped at has a date it can’t read. Fixing that row lets the rest import; I’ve also asked our engineers to show the row and the reason instead of a general error." },
]

const wantsFixture = (): "worst" | "empty" | undefined => {
	if (!import.meta.env.DEV || typeof location === "undefined") return undefined
	const fixture = new URLSearchParams(location.search).get("fixture")
	return fixture === "worst" || fixture === "empty" ? fixture : undefined
}

/** The implementation the app runs. Swap in your backend's Layer here. */
export const HelpdeskLive = Helpdesk.sample
