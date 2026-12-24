import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
	AUDIT_PAGE,
	AuditLog,
	AuditLogEvents,
	AuditLogMessage,
	type AuditEntry,
	type AuditFilter,
	auditTime,
	filterAudit,
} from "../src/Audit.ts"
import { run, ssr, textOf } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

const entries: ReadonlyArray<AuditEntry> = [
	{
		id: "e1",
		at: "2026-11-29T16:02:00Z",
		actor: { id: "scout", name: "Scout", kind: "agent" },
		onBehalfOf: { id: "ana", name: "Ana", kind: "person" },
		via: "MCP",
		action: "Posted a reply in",
		target: { label: "Launch thread", href: "/t/1" },
		place: "#design",
		kind: "session",
		result: { status: "succeeded", label: "Approved by Ben" },
		rowAction: "End session",
	},
	{
		id: "e2",
		at: "2026-11-29T15:40:00Z",
		actor: { id: "scout", name: "Scout", kind: "agent" },
		action: "Called api.example.com",
		place: "#incidents",
		kind: "network",
		result: { status: "refused", label: "Blocked", reason: "Outside the allowed hosts" },
	},
	{
		id: "e3",
		at: "2026-11-28T09:15:00Z",
		actor: { id: "ben", name: "Ben Okafor", kind: "person" },
		action: "Changed the spend limit to $500",
		kind: "settings",
		result: { status: "succeeded" },
		detail: "was $300",
	},
]

const filters: ReadonlyArray<AuditFilter> = [
	{
		id: "who",
		label: "Who",
		field: "actor",
		options: [
			{ value: "scout", label: "Scout" },
			{ value: "ben", label: "Ben Okafor" },
		],
	},
	{
		id: "kind",
		label: "Kind",
		field: "kind",
		options: [
			{ value: "session", label: "Sessions" },
			{ value: "network", label: "Network" },
			{ value: "settings", label: "Settings" },
		],
	},
]

const PageMessage = UiSchema.TaggedEnum({
	Filtered: { selected: Schema.Record(Schema.String, Schema.String) },
	Ended: { id: Schema.String },
})

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({}),
	model: Schema.Struct({ selected: Schema.Record(Schema.String, Schema.String), ended: Schema.Array(Schema.String) }),
	message: PageMessage,
}).make({
	init: () => ({ selected: {}, ended: [] }),
	update: {
		Filtered: ($, { selected }) => $.evolve({ selected }),
		Ended: ($, { id }) => $.evolve({ ended: [...$.model.ended, id] }),
	},
	view: (h, model) =>
		AuditLog(h, {
			props: {
				agentId: "audit",
				label: "Activity",
				entries: filterAudit(entries, filters, model.selected).map((e) =>
					model.ended.includes(e.id) ? { ...e, result: { status: "info" as const, label: "Ended" } } : e,
				),
				filters,
				selected: model.selected,
				hasMore: true,
				timeZone: "UTC",
			},
			onEmit: {
				RequestedFilters: ({ selected }) => PageMessage.Filtered({ selected }),
				RequestedMore: () => undefined,
				RequestedRowAction: ({ id }) => PageMessage.Ended({ id }),
				RequestedQuery: () => undefined,
				RequestedExport: () => undefined,
			},
		}),
})

describe("K-AUDIT", () => {
	it("filters in memory: every chosen filter must match", () => {
		expect(filterAudit(entries, filters, {}).map((e) => e.id)).toEqual(["e1", "e2", "e3"])
		expect(filterAudit(entries, filters, { who: "scout" }).map((e) => e.id)).toEqual(["e1", "e2"])
		expect(filterAudit(entries, filters, { who: "scout", kind: "network" }).map((e) => e.id)).toEqual(["e2"])
		expect(filterAudit(entries, filters, { who: "", kind: "settings" }).map((e) => e.id)).toEqual(["e3"])
		expect(auditTime("2026-11-29T16:02:00Z", "UTC", "en-US")).toBe("Nov 29, 4:02 PM")
	})

	it("renders a native table: who for whom, what, where, and the outcome with its reason", async () => {
		const html = await ssr(AuditLog, { label: "Activity", entries, filters, hasMore: true, timeZone: "UTC" })
		const text = textOf(html)
		expect(html).toContain("<table")
		expect(html).toMatch(/<th scope="col"[^>]*>Outcome<\/th>/)
		expect(html).toContain('<time datetime="2026-11-29T16:02:00Z"')
		expect(text).toContain("for Ana · via MCP")
		expect(text).toContain("Approved by Ben")
		expect(text).toContain("Blocked Outside the allowed hosts")
		expect(text).toContain("was $300")
		expect(text).toContain("Load older entries")
		expect(html).toContain('aria-label="End session: Scout, Nov 29, 4:02 PM"')
		const empty = textOf(await ssr(AuditLog, { label: "Activity", entries: [], emptyTitle: "No admin actions yet" }))
		expect(empty).toContain("No admin actions yet")
	})

	it("draws five thousand entries a page at a time, then asks the app for older ones", async () => {
		const many = Array.from({ length: 5000 }, (_, i): AuditEntry => ({ ...entries[0]!, id: `m${i}`, action: `Did thing ${i}` }))
		const html = await ssr(AuditLog, { label: "Activity", entries: many })
		expect(html).toContain("Did thing 99 ")
		expect(html).not.toContain("Did thing 100 ")
		expect(textOf(html)).toContain("Showing 100 of 5,000")
		await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(AuditLog, { label: "Activity", entries: many.slice(0, AUDIT_PAGE * 2), hasMore: true })
			s.send(AuditLogMessage.ClickedMore())
			expect(s.model.pages).toBe(1)
			s.send(AuditLogMessage.ClickedMore()).emitted(AuditLogEvents.RequestedMore())
			// the older ones draw when they come, without a second press
			expect(s.model.pages).toBe(2)
		})))
	})

	it("story: a filter change asks for the whole selection; more and row actions ask the app", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(AuditLog, { label: "Activity", entries, filters, selected: { kind: "session" }, hasMore: true })
					s.send(AuditLogMessage.PickedFilter({ filter: "who", value: "ben" })).emitted(
						AuditLogEvents.RequestedFilters({ selected: { kind: "session", who: "ben" } }),
					)
					s.send(AuditLogMessage.PickedFilter({ filter: "nope", value: "x" }))
					s.send(AuditLogMessage.ClearedFilters()).emitted(AuditLogEvents.RequestedFilters({ selected: {} }))
					s.send(AuditLogMessage.ClickedMore()).emitted(AuditLogEvents.RequestedMore())
					s.send(AuditLogMessage.ClickedRowAction({ id: "e1" })).emitted(AuditLogEvents.RequestedRowAction({ id: "e1" }))
					s.send(AuditLogMessage.ClickedRowAction({ id: "e2" }))
				}),
			),
		))

	it("agents read entries, filter, and take a row action only with confirmation", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act } = yield* withAgent(Page, {}, { allow: ["AuditLog.*"], confirm: true })
				const before = yield* snapshot("audit")
				expect(before.state.entries[0]).toMatchObject({
					actor: "Scout",
					actorKind: "agent",
					onBehalfOf: "Ana",
					result: "Approved by Ben",
					rowAction: "End session",
				})
				const bad = yield* act([{ id: "audit", action: "PickedFilter", input: { filter: "kind", value: "games" } }])
				expect(bad.results[0].error).toBe("Kind has no option games.")
				const filtered = yield* act([{ id: "audit", action: "PickedFilter", input: { filter: "kind", value: "network" } }])
				expect(filtered.results[0].after.entries.map((e: { id: string }) => e.id)).toEqual(["e2"])
				yield* act([{ id: "audit", action: "PickedFilter", input: { filter: "kind", value: "" } }])
				const ended = yield* act([
					{
						id: "audit",
						action: "ClickedRowAction",
						input: { id: "e1" },
						target: { id: "e1", rowAction: "End session", result: "Approved by Ben" },
					},
				])
				expect(ended.results[0].error).toBeUndefined()
				expect((yield* snapshot("audit")).state.entries[0].result).toBe("Ended")
			}),
		).then(() =>
			run(
				Effect.gen(function* () {
					const { act } = yield* withAgent(Page, {}, { allow: ["AuditLog.*"] })
					const refused = yield* act([
						{
							id: "audit",
							action: "ClickedRowAction",
							input: { id: "e1" },
							target: { id: "e1", rowAction: "End session", result: "Approved by Ben" },
						},
					])
					expect(refused.results[0].error).toContain("needs a person to confirm")
				}),
			),
		))
})
