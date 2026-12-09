import { Schema } from "effect"
import { describe, expect, it, vi } from "vitest"

// every decode, counted
const decodes = vi.hoisted(() => ({ n: 0 }))
vi.mock("effect", async (original) => {
	const actual = await original<typeof import("effect")>()
	const decodeUnknownOption = ((schema: never) => {
		const decode = actual.Schema.decodeUnknownOption(schema)
		return (input: unknown) => (decodes.n++, decode(input))
	}) as unknown as typeof actual.Schema.decodeUnknownOption
	return { ...actual, Schema: { ...actual.Schema, decodeUnknownOption } }
})

const { IssueValues, issueValues } = await import("../../src/templates/issue-tracker/domain/IssueValues.ts")

// An issue's typed values, read once for each of 10,000 issues before the list can show.

describe("issue values", () => {
	it("reads well-formed values without decoding them", () => {
		// decoding each of 10,000 issues took 150 ms on an Android phone
		decodes.n = 0
		const values = Array.from({ length: 10_000 }, (_, i) => ({ status: "todo", team: i % 2 === 0 ? "web" : null, project: undefined, subscribers: ["ana"], points: i }))
		// a value left out arrives as undefined from storage, though the type says it can't
		const read = values.map((v) => issueValues({ values: v } as unknown as Parameters<typeof issueValues>[0]))
		expect(decodes.n).toBe(0)
		expect(read[0]).toEqual({ status: "todo", team: "web", project: undefined, subscribers: ["ana"] })
	})

	it("reads what the Schema reads, and nothing when the Schema refuses", () => {
		const decode = Schema.decodeUnknownOption(IssueValues)
		for (const v of [
			{ status: "done", created: "2026-12-01", source: "email", cycle: null, milestone: "m1" },
			{ status: 3 },
			{ team: 4 },
			{ subscribers: ["ana", 2] },
			{ subscribers: "ana" },
			{ status: undefined, subscribers: undefined },
			{},
		]) {
			const want = decode(v)
			expect(issueValues({ values: v as never })).toEqual(want._tag === "Some" ? want.value : {})
		}
	})
})
