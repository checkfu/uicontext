import { describe, expect, it } from "@effect/vitest"
import { Schema } from "effect"
import { diff, diffWords, words } from "../src/domain/Diff.ts"

const Token = Schema.Literals(["a", "b", "c", "d", "e"])
const before = <T>(changes: ReadonlyArray<{ readonly op: string; readonly value: T }>) =>
	changes.filter((change) => change.op !== "insert").map((change) => change.value)
const after = <T>(changes: ReadonlyArray<{ readonly op: string; readonly value: T }>) =>
	changes.filter((change) => change.op !== "delete").map((change) => change.value)

describe("diff", () => {
	it.prop("a diff replays to both of its sides", [Schema.Array(Token), Schema.Array(Token)], ([a, b]) => {
		const changes = diff(a, b)
		expect(before(changes)).toEqual(a)
		expect(after(changes)).toEqual(b)
	})

	it.prop("a diff of a list with itself changes nothing", [Schema.Array(Token)], ([a]) => {
		expect(diff(a, a).every((change) => change.op === "equal")).toBe(true)
	})

	it.prop("a diff past its edit limit still replays", [Schema.Array(Token), Schema.Array(Token), Schema.Int], ([a, b, limit]) => {
		const changes = diff(a, b, Math.abs(limit) % 4)
		expect(before(changes)).toEqual(a)
		expect(after(changes)).toEqual(b)
	})

	it.prop("a word diff replays to both texts", [Schema.String, Schema.String], ([a, b]) => {
		const changes = diffWords(a, b)
		expect(before(changes).join("")).toBe(words(a).join(""))
		expect(after(changes).join("")).toBe(words(b).join(""))
	})
})
