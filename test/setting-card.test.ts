import { describe, expect, it } from "vitest"
import { choiceEntries, choiceLabel, choicePicked, type SettingControl } from "../src/SettingCard.core.ts"

// A Setting Card's choice: its words, its menu, and what a pick asks for.

const review: Extract<SettingControl, { _tag: "Choice" }> = { _tag: "Choice", value: "one", options: [{ value: "none", label: "None" }, { value: "one", label: "One" }, { value: "two", label: "Two", description: "Needs two maintainers" }] }

describe("setting card", () => {
	it("names the chosen option, or the raw value the options don't list", () => {
		expect(choiceLabel(review)).toBe("One")
		expect(choiceLabel({ ...review, value: "three" })).toBe("three")
	})

	it("offers the options as one radio group titled by the setting", () => {
		expect(choiceEntries("Reviews before merge", review)).toEqual([{
			_tag: "Radio", group: "setting", label: "Reviews before merge", value: "one",
			options: [{ value: "none", label: "None" }, { value: "one", label: "One" }, { value: "two", label: "Two", description: "Needs two maintainers" }],
		}])
	})

	it("asks only for a different listed value", () => {
		expect(choicePicked(review, "two")).toBe("two")
		expect(choicePicked(review, "one")).toBeNull()
		expect(choicePicked(review, "nine")).toBeNull()
	})
})
