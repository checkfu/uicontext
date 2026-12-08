import { Schema } from "effect"
import { parseMoney } from "./Shop.ts"
import type { Discount } from "./Store.ts"
import type { StatusTone } from "./Orders.ts"

// Discount codes with no host: the draft a merchant fills, what's wrong with it, the code it makes,
// where a code stands today, and the changes to a code.

export const DiscountDraft = /* @__PURE__ */ Schema.Struct({ code: Schema.String, kind: Schema.String, value: Schema.String, min: Schema.String, limit: Schema.String, ends: Schema.String, tried: Schema.Boolean })
export type DiscountDraft = typeof DiscountDraft.Type

export const emptyDraft: DiscountDraft = { code: "", kind: "percent", value: "", min: "", limit: "", ends: "", tried: false }

/** What's wrong with the draft, by field. */
export const draftProblems = (d: DiscountDraft) => {
	const p: Partial<Record<"code" | "value" | "min" | "limit", string>> = {}
	if (!/^[A-Za-z0-9_-]{3,24}$/u.test(d.code.trim())) p.code = "Use 3 to 24 letters, numbers, dashes or underscores."
	if (d.kind === "percent") {
		const n = Number(d.value)
		if (d.value.trim() === "" || !Number.isFinite(n) || n <= 0 || n > 100) p.value = "Enter a percentage from 1 to 100."
	}
	if (d.kind === "fixed" && (parseMoney(d.value) ?? 0) <= 0) p.value = "Enter an amount like 20 or 12.50."
	if (d.min.trim() !== "" && parseMoney(d.min) === null) p.min = "Enter an amount, or leave it empty."
	if (d.limit.trim() !== "" && !/^\d+$/u.test(d.limit.trim())) p.limit = "Enter a whole number, or leave it empty."
	return p
}

/** Where a code stands today, in words a merchant uses. */
export const standing = (d: Discount, today: string): { readonly label: string; readonly tone: StatusTone } =>
	!d.active ? { label: "Off", tone: "neutral" }
	: d.startsAt.slice(0, 10) > today ? { label: "Scheduled", tone: "info" }
	: d.endsAt !== null && d.endsAt.slice(0, 10) < today ? { label: "Expired", tone: "neutral" }
	: d.usageLimit !== null && d.used >= d.usageLimit ? { label: "Used up", tone: "warning" }
	: { label: "Active", tone: "success" }

const words = ["COZY", "FERN", "THANKS", "HELLO", "WINTER", "CRAFT", "SLOW"]

/** A code from a word and a number, not random: the same press gives the same code in a test. */
export const generatedCode = (n: number) => `${words[n % words.length]}${10 + ((n * 7) % 40)}`

export const DiscountChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Create", { code: Schema.String, kind: Schema.Literals(["percent", "fixed", "shipping"]), value: Schema.Number, minSubtotal: Schema.Number, endsAt: Schema.NullOr(Schema.String), usageLimit: Schema.NullOr(Schema.Number) }),
	Schema.TaggedStruct("Active", { id: Schema.String, active: Schema.Boolean }),
	Schema.TaggedStruct("Delete", { id: Schema.String, code: Schema.String }),
])
export type DiscountChange = typeof DiscountChange.Type

/** The code a valid draft creates. */
export const createOf = (d: DiscountDraft): DiscountChange => {
	const kind = d.kind === "fixed" ? "fixed" : d.kind === "shipping" ? "shipping" : "percent"
	const value = kind === "percent" ? Number(d.value) : kind === "fixed" ? parseMoney(d.value) ?? 0 : 0
	return {
		_tag: "Create", code: d.code.trim(), kind, value, minSubtotal: parseMoney(d.min) ?? 0,
		endsAt: /^\d{4}-\d{2}-\d{2}$/u.test(d.ends) ? d.ends : null, usageLimit: d.limit.trim() === "" ? null : Number(d.limit),
	}
}
