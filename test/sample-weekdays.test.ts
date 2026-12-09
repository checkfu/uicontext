import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { sampleNow } from "../src/templates/shared/clock.ts"

// The sample world runs on one clock that starts at `sampleNow`, so a weekday written next to a date
// in the sample data ("Friday, Dec 4", "Monday the 7th") has to be that date's weekday.

const root = join(import.meta.dirname, "../src/templates")
const files = (dir: string): ReadonlyArray<string> =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith(".ts") ? [join(dir, entry.name)] : [])

const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
const day = String.raw`(Sun|Mon|Tues?|Wed(?:nes)?|Thu(?:rs)?|Fri|Sat(?:ur)?)(?:day)?`
const month = String.raw`(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?`
const now = Date.parse(sampleNow)

/** The date nearest the sample clock with this month and day. */
const nearest = (monthIndex: number, date: number) => {
	const year = new Date(now).getUTCFullYear()
	return [year - 1, year, year + 1]
		.map((y) => Date.UTC(y, monthIndex, date))
		.sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0]!
}
const weekdayOf = (ms: number) => weekdays[new Date(ms).getUTCDay()]!
const named = (word: string) => weekdays.find((w) => w.startsWith(word.toLowerCase().slice(0, 3)))!

const mentions = files(root).flatMap((file) => {
	const text = readFileSync(file, "utf8")
	const found: Array<{ readonly where: string; readonly said: string; readonly is: string }> = []
	const where = (index: number) => `${file.slice(root.length + 1)}:${text.slice(0, index).split("\n").length}`
	// "Friday, Dec 4", "Thursday December 3", or with its year, "Sunday, November 7, 2027"
	for (const m of text.matchAll(new RegExp(String.raw`\b${day},? ${month} (\d{1,2})\b(?:, (\d{4})\b)?`, "g"))) {
		const monthIndex = months.indexOf(m[2]!.slice(0, 3).toLowerCase())
		const date = m[4] === undefined ? nearest(monthIndex, Number(m[3])) : Date.UTC(Number(m[4]), monthIndex, Number(m[3]))
		found.push({ where: where(m.index), said: m[0], is: weekdayOf(date) })
	}
	// "Dec 4 (Friday)"
	for (const m of text.matchAll(new RegExp(String.raw`\b${month} (\d{1,2}) \(${day}\)`, "g")))
		found.push({ where: where(m.index), said: m[0], is: weekdayOf(nearest(months.indexOf(m[1]!.slice(0, 3).toLowerCase()), Number(m[2]))) })
	// "Monday the 7th": the nearest such date
	for (const m of text.matchAll(new RegExp(String.raw`\b${day} the (\d{1,2})(?:st|nd|rd|th)\b`, "g"))) {
		const date = Number(m[2])
		const month = new Date(now).getUTCMonth()
		const candidates = [month - 1, month, month + 1].map((index) => nearest((index + 12) % 12, date))
		const closest = candidates.sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0]!
		found.push({ where: where(m.index), said: m[0], is: weekdayOf(closest) })
	}
	return found.map((f) => ({ ...f, wrote: named(f.said.match(new RegExp(day))![0]) }))
})

describe("sample weekdays", () => {
	it("finds the dated weekdays it checks", () => {
		expect(mentions.length).toBeGreaterThan(0)
	})

	it("writes every weekday next to a date as that date's weekday", () => {
		const wrong = mentions.filter((m) => m.wrote !== m.is).map((m) => `${m.where}: "${m.said}" is a ${m.is}`)
		expect(wrong).toEqual([])
	})
})
