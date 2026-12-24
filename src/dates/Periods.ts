import { Schema } from "effect"
import { dayParts, endOfMonth, endOfQuarter, firstOfMonth, IsoDate, monthOfWord, normalize } from "./DateMath.ts"

// A date can mean a span: a target "in Q4" or "by May". It's stored as the span's last day, an
// ordinary ISO day that sorts and compares with the rest, plus the period that says how to show it.

export const DatePeriod = /* @__PURE__ */ Schema.Literals(["day", "month", "quarter", "half", "year"])
export type DatePeriod = typeof DatePeriod.Type

/** The last day of the period `iso` falls in. */
export const periodEnd = (iso: IsoDate, period: DatePeriod): IsoDate => {
	const { year, month } = dayParts(iso)
	switch (period) {
		case "day":
			return iso
		case "month":
			return endOfMonth(iso)
		case "quarter":
			return endOfQuarter(iso)
		case "half":
			return endOfMonth(firstOfMonth(year, month <= 6 ? 6 : 12))
		case "year":
			return endOfMonth(firstOfMonth(year, 12))
	}
}

/** Which quarter (1–4) or half (1–2) a day falls in. */
export const quarterOf = (iso: IsoDate) => Math.ceil(dayParts(iso).month / 3)
export const halfOf = (iso: IsoDate) => (dayParts(iso).month <= 6 ? 1 : 2)

/** The span a person typed, or null when it's a day or not a date: "Q4", "q1 2027", "H2", "May", "may 2027", "2027". */
export const parsePeriod = (input: string, context: { readonly today: IsoDate; readonly locale?: string | undefined }): { readonly value: IsoDate; readonly period: DatePeriod } | null => {
	const text = normalize(input).replaceAll(",", " ").replaceAll(/\s+/gu, " ")
	const thisYear = dayParts(context.today).year
	// without a year, the next one that hasn't ended
	const upcoming = (end: (year: number) => IsoDate, period: DatePeriod) => {
		const now = end(thisYear)
		return { value: now >= context.today ? now : end(thisYear + 1), period }
	}
	const inYear = (end: (year: number) => IsoDate, period: DatePeriod, text: string | undefined) => {
		if (text === undefined) return upcoming(end, period)
		const year = text.length <= 2 ? 2000 + Number(text) : Number(text)
		return year === 0 ? null : { value: end(year), period }
	}
	const span = /^(?:(\d{4}) )?([qh])([1-4])(?: (\d{2}|\d{4}))?$/u.exec(text) ?? /^(\d{4})[- ]?([qh])([1-4])()$/u.exec(text)
	if (span !== null) {
		const [, before, kind, n, after] = span
		const index = Number(n)
		if (kind === "h" && index > 2) return null
		const lastMonth = kind === "q" ? index * 3 : index * 6
		return inYear((y) => endOfMonth(firstOfMonth(y, lastMonth)), kind === "q" ? "quarter" : "half", before ?? (after === "" ? undefined : after))
	}
	if (/^\d{4}$/u.test(text)) return inYear((y) => endOfMonth(firstOfMonth(y, 12)), "year", text)
	const words = text.split(" ")
	if (words.length <= 2 && !/\d/u.test(words[0]!)) {
		const month = monthOfWord(words[0]!, context.locale)
		const year = words[1]
		// a month takes a full year: "may 20" is a day
		if (month === null || (year !== undefined && !/^\d{4}$/u.test(year))) return null
		return inYear((y) => endOfMonth(firstOfMonth(y, month)), "month", year)
	}
	return null
}
