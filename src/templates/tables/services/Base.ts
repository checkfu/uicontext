import { Context, Effect, Layer, Ref, Schema } from "effect"
import type { Actor } from "../../../domain/Actor.ts"
import { type Item, type Property, type SavedView, type Value } from "../../../domain/Record.ts"
import { ProposedChange } from "../../../domain/Proposal.ts"
import { ConversationMessage } from "../../../Conversation.core.ts"
import { readValue, sameValue } from "../../../domain/RecordQuery.ts"
import { read, roundTrip, type SampleTime, sampleTime, type Unreachable } from "../../shared/sample.ts"
import {
	applyEdit, asValue, compute, crmAssistant, crmMe, type Data, fieldsWithLinks, linkCompanies, linksOf, noun, RecordNotFound, RecordRefused,
	type RecordDetail, refusal, removeRecords, type TableName, type ViewDraft,
} from "../domain/Base.ts"
import {
	assistantChanges, assistantEdits, assistantGreeting, companiesSeed, companyFields, companyViews, contactFields, contactsSeed, contactViews,
} from "./seed.ts"

// Every read and write the database makes goes through this service: records, fields and saved
// views per table, and the assistant's conversation and proposals. Queries and Commands capture it;
// no page names it. To use your backend, implement `Base` (over HTTP, a sync engine, a database
// client) and point `BaseLive` at your Layer.

/** The assistant beside the tables: what was said, and what it proposes. */
export const AssistantState = Schema.Struct({ messages: Schema.Array(ConversationMessage), changes: Schema.Array(ProposedChange) })
export type AssistantState = typeof AssistantState.Type

/** Moves every date field of the sample records by the sample's shift. */
const freshDates = (records: ReadonlyArray<Item>, fields: ReadonlyArray<Property>, time: SampleTime): ReadonlyArray<Item> => {
	const dates = fields.filter((f) => f.kind === "date").map((f) => f.key)
	return records.map((record) => ({
		...record,
		values: { ...record.values, ...Object.fromEntries(dates.flatMap((key) => {
			const value = record.values[key]
			return typeof value === "string" && value !== "" ? [[key, time.day(value)]] : []
		})) },
	}))
}

export class Base extends Context.Service<Base, {
	readonly records: (table: TableName) => Effect.Effect<ReadonlyArray<Item>, Unreachable>
	readonly record: (table: TableName, id: string) => Effect.Effect<RecordDetail, RecordNotFound>
	readonly create: (table: TableName, record: { readonly title: string; readonly values: Readonly<Record<string, unknown>> }) => Effect.Effect<Item>
	/**
	 * changes one field. `before`, when the caller sends it, is what its cell showed as the person began
	 * the change: a record that holds something else by now is refused, as a backend many people write
	 * to at once would refuse it
	 */
	readonly update: (table: TableName, edit: { readonly id: string; readonly key: string; readonly value: Value; readonly before?: Value }) => Effect.Effect<Item, RecordRefused | RecordNotFound>
	readonly remove: (table: TableName, ids: ReadonlyArray<string>) => Effect.Effect<void>
	/** a table's fields, with each relation's choices read from the records it links to */
	readonly fields: (table: TableName) => Effect.Effect<ReadonlyArray<Property>, Unreachable>
	readonly saveField: (table: TableName, field: Property) => Effect.Effect<Property>
	readonly deleteField: (table: TableName, key: string) => Effect.Effect<void>
	readonly views: (table: TableName) => Effect.Effect<ReadonlyArray<SavedView>, Unreachable>
	readonly saveView: (table: TableName, draft: ViewDraft) => Effect.Effect<SavedView>
	readonly deleteView: (table: TableName, id: string) => Effect.Effect<void>
	readonly assistant: Effect.Effect<AssistantState>
	/** sends the person's message; the assistant's reply is in the next read */
	readonly ask: (ask: { readonly text: string; readonly mode: "build" | "ask"; readonly at: string }) => Effect.Effect<void>
	/** applies proposals through the same rules as an edit; the first refusal's reason, if any */
	readonly accept: (ids: ReadonlyArray<string>) => Effect.Effect<void, RecordRefused>
	readonly undo: (id: string) => Effect.Effect<void>
	readonly dismiss: (id: string) => Effect.Effect<void>
	/** the record a proposal changes, to open it */
	readonly proposalTarget: (id: string) => Effect.Effect<{ readonly table: TableName; readonly id: string } | null>
}>()("tables/Base") {
	/**
	 * An in-memory CRM base with sample companies and contacts, and a short delay on every call. It
	 * keeps relations in step, recomputes rollups and the formula, and refuses one rule as a backend
	 * would: a company can't be Won without a contract file.
	 */
	static readonly sample = Layer.effect(Base, Effect.gen(function* () {
		// the sample's dates move to today, so "closes in 2 weeks" stays true
		const time = yield* sampleTime
		const data = yield* Ref.make<Data>(compute({
			Companies: freshDates(companiesSeed, companyFields, time),
			Contacts: freshDates(contactsSeed, contactFields, time),
		}))
		const fields = yield* Ref.make<Readonly<Record<TableName, ReadonlyArray<Property>>>>({ Companies: companyFields, Contacts: contactFields })
		const views = yield* Ref.make<Readonly<Record<TableName, ReadonlyArray<SavedView>>>>({ Companies: companyViews, Contacts: contactViews })
		const talk = yield* Ref.make<AssistantState>({ messages: assistantGreeting.map((m) => ({ ...m, at: time.instant(m.at) })), changes: assistantChanges })
		const next = yield* Ref.make(1)
		const find = (table: TableName, id: string) => Effect.flatMap(Ref.get(data), (all) => {
			const record = all[table].find((r) => r.id === id)
			return record === undefined ? Effect.fail(new RecordNotFound({ table, id })) : Effect.succeed(record)
		})
		const setStatus = (id: string, status: ProposedChange["status"]) =>
			Ref.update(talk, (t) => ({ ...t, changes: t.changes.map((c) => (c.id === id ? { ...c, status } : c)) }))
		const reply = (mode: "build" | "ask", all: Data) => mode === "build"
			? "The proposals below cover what I found. Accept the ones you agree with."
			: `${all.Companies.filter((c) => c.values["stage"] === "negotiation").length} companies are in negotiation; the biggest is Wayfinder at $240,000.`
		return Base.of({
			records: (table) => read(Effect.map(Ref.get(data), (all) => all[table])),
			record: (table, id) => roundTrip(Effect.gen(function* () {
				const record = yield* find(table, id)
				return { record, links: linksOf(yield* Ref.get(data), table, record) }
			})),
			create: (table, { title, values }) => roundTrip(Effect.gen(function* () {
				const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
				const record: Item = {
					id: `new-${n}`,
					title: title.trim() !== "" ? title.trim() : `Untitled ${noun[table][0]}`,
					values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, asValue(v)])),
				}
				const all = yield* Ref.updateAndGet(data, (d) => compute(linkCompanies({ ...d, [table]: [record, ...d[table]] } as Data)))
				return all[table].find((r) => r.id === record.id) ?? record
			})),
			update: (table, { id, key, value, before }) => roundTrip(Effect.gen(function* () {
				const record = yield* find(table, id)
				if (before !== undefined && !sameValue(before, readValue(record, key))) {
					return yield* new RecordRefused({ reason: "Someone changed this field just now. It shows theirs: write yours again to replace it." })
				}
				const all = yield* Ref.get(data)
				const reason = refusal(all, table, id, key, value)
				if (reason !== null) return yield* new RecordRefused({ reason })
				const changed = applyEdit(all, table, id, key, value)
				yield* Ref.set(data, changed)
				return changed[table].find((r) => r.id === id)!
			})),
			remove: (table, ids) => roundTrip(Ref.update(data, (d) => removeRecords(d, table, ids))),
			fields: (table) => read(Effect.gen(function* () {
				return fieldsWithLinks((yield* Ref.get(fields))[table], yield* Ref.get(data))
			})),
			saveField: (table, field) => roundTrip(Effect.as(Ref.update(fields, (all) => ({
				...all,
				[table]: all[table].some((f) => f.key === field.key) ? all[table].map((f) => (f.key === field.key ? field : f)) : [...all[table], field],
			})), field)),
			deleteField: (table, key) => roundTrip(Ref.update(fields, (all) => ({ ...all, [table]: all[table].filter((f) => f.key !== key) }))),
			views: (table) => read(Effect.map(Ref.get(views), (all) => all[table])),
			saveView: (table, { id, label, view }) => roundTrip(Effect.gen(function* () {
				const all = (yield* Ref.get(views))[table]
				const existing = id === null ? undefined : all.find((v) => v.id === id)
				const saved = existing !== undefined ? { ...existing, label, view } : { id: `view-${yield* Ref.getAndUpdate(next, (x) => x + 1)}`, label, view }
				yield* Ref.update(views, (v) => ({ ...v, [table]: existing !== undefined ? all.map((x) => (x.id === saved.id ? saved : x)) : [...all, saved] }))
				return saved
			})),
			deleteView: (table, id) => roundTrip(Ref.update(views, (v) => ({ ...v, [table]: v[table].filter((x) => x.id !== id) }))),
			assistant: roundTrip(Ref.get(talk)),
			ask: ({ text, mode, at }) => roundTrip(Effect.gen(function* () {
				const all = yield* Ref.get(data)
				yield* Ref.update(talk, (t) => ({ ...t, messages: [...t.messages,
					{ id: `ask-${t.messages.length}`, actor: crmMe as Actor, at, body: text },
					{ id: `answer-${t.messages.length}`, actor: crmAssistant as Actor, at, body: reply(mode, all) }] }))
			})),
			accept: (ids) => roundTrip(Effect.gen(function* () {
				let reason: string | null = null
				for (const id of ids) {
					const edit = assistantEdits[id]
					const change = (yield* Ref.get(talk)).changes.find((c) => c.id === id)
					if (edit === undefined || change?.status !== "proposed") continue
					const all = yield* Ref.get(data)
					const why = refusal(all, edit.dataset, edit.item, edit.key, edit.after)
					if (why !== null) {
						reason ??= why
						continue
					}
					yield* Ref.set(data, applyEdit(all, edit.dataset, edit.item, edit.key, edit.after))
					yield* setStatus(id, "accepted")
				}
				if (reason !== null) return yield* new RecordRefused({ reason })
			})),
			undo: (id) => roundTrip(Effect.gen(function* () {
				const edit = assistantEdits[id]
				if (edit === undefined) return
				yield* Ref.update(data, (d) => applyEdit(d, edit.dataset, edit.item, edit.key, edit.before))
				yield* setStatus(id, "undone")
			})),
			dismiss: (id) => roundTrip(Effect.gen(function* () {
				const change = (yield* Ref.get(talk)).changes.find((c) => c.id === id)
				if (change?.status === "proposed") yield* setStatus(id, "dismissed")
			})),
			proposalTarget: (id) => Effect.sync(() => {
				const edit = assistantEdits[id]
				return edit === undefined ? null : { table: edit.dataset, id: edit.item }
			}),
		})
	}))
}

/** The implementation the app runs. Swap in your backend's Layer here. */
export const BaseLive = Base.sample
