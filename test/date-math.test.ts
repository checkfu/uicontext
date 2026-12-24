import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
	addDays,
	addMonths,
	boundsOf,
	dateLayout,
	dateProblem,
	daysBetween,
	describeZones,
	epochDay,
	firstDayOfWeek,
	formatOffset,
	formatRange,
	formatTimeOfDay,
	fromEpochDay,
	instantMillis,
	IsoDate,
	IsoDateTime,
	isoInstant,
	isoOf,
	IsoTime,
	parseDate,
	parseDateTime,
	parseTime,
	presetOf,
	previousPeriod,
	rangePresets,
	searchZones,
	startOfWeek,
	uses12Hour,
	wallTime,
	weekdayOf,
	zonedInstant,
	zoneOffset,
} from "../src/dates/DateMath.ts"
import { segmentsOf, step, type, valueOf, draftOf, emptyDraft } from "../src/dates/Segments.ts"

describe("calendar arithmetic", () => {
	it("knows leap days and rejects days that don't exist", () => {
		expect(isoOf(2028, 2, 29)).toBe("2028-02-29")
		expect(isoOf(2026, 2, 29)).toBeNull()
		expect(isoOf(2100, 2, 29)).toBeNull()
		expect(isoOf(2000, 2, 29)).toBe("2000-02-29")
		expect(isoOf(2026, 4, 31)).toBeNull()
	})

	it("counts days as integers across years and centuries", () => {
		expect(epochDay("1970-01-01")).toBe(0)
		expect(fromEpochDay(epochDay("2026-12-31") + 1)).toBe("2027-01-01")
		expect(addDays("2028-02-28", 1)).toBe("2028-02-29")
		expect(addDays("2026-03-08", 1)).toBe("2026-03-09")
		expect(addDays("0001-01-01", 0)).toBe("0001-01-01")
		expect(weekdayOf("2026-12-02")).toBe(3)
	})

	it("clamps to the end of a shorter month", () => {
		expect(addMonths("2026-01-31", 1)).toBe("2026-02-28")
		expect(addMonths("2028-01-31", 1)).toBe("2028-02-29")
		expect(addMonths("2028-02-29", 12)).toBe("2029-02-28")
		expect(addMonths("2026-12-15", 1)).toBe("2027-01-15")
		expect(addMonths("2027-01-15", -1)).toBe("2026-12-15")
	})

	it("starts the week on the locale's day", () => {
		expect(firstDayOfWeek("en-US")).toBe(0)
		expect(firstDayOfWeek("en-GB")).toBe(1)
		expect(firstDayOfWeek("de-DE")).toBe(1)
		expect(startOfWeek("2026-12-02", 0)).toBe("2026-11-29")
		expect(startOfWeek("2026-12-02", 1)).toBe("2026-11-30")
		expect(startOfWeek("2027-01-01", 1)).toBe("2026-12-28")
	})
})

describe("rules", () => {
	it("drops min and max that contradict each other", () => {
		expect(boundsOf({ min: "2027-01-10", max: "2027-01-01" })).toEqual({ min: null, max: null })
		expect(boundsOf({ min: "2027-01-01", max: "nope" })).toEqual({ min: "2027-01-01", max: null })
	})

	it("says why a day can't be picked", () => {
		expect(dateProblem("2026-12-01", { min: "2026-12-02" }, "en-US")).toBe("Pick a date on or after Dec 2, 2026.")
		expect(dateProblem("2027-02-01", { min: "2026-12-02", max: "2027-01-31" }, "en-US")).toBe("Pick a date from Dec 2, 2026 to Jan 31, 2027.")
		expect(dateProblem("2026-12-05", { unavailable: { weekdays: [0, 6] } }, "en-US")).toBe("Weekends aren't available. Pick a weekday.")
		expect(dateProblem("2026-12-25", { unavailable: { dates: ["2026-12-25"] } }, "en-US")).toBe("Dec 25, 2026 isn't available.")
		expect(dateProblem("2026-12-04", { unavailable: { weekdays: [0, 6] } }, "en-US")).toBeNull()
	})
})

describe("locale layout", () => {
	it("orders the parts as the locale writes them", () => {
		expect(dateLayout("en-US")).toMatchObject({ order: ["month", "day", "year"], separator: "/" })
		expect(dateLayout("en-GB")).toMatchObject({ order: ["day", "month", "year"], separator: "/" })
		expect(dateLayout("de-DE")).toMatchObject({ order: ["day", "month", "year"], separator: "." })
		expect(dateLayout("ja-JP").order).toEqual(["year", "month", "day"])
	})

	it("uses the locale's clock", () => {
		expect(uses12Hour("en-US")).toBe(true)
		expect(uses12Hour("en-GB")).toBe(false)
		expect(uses12Hour("de-DE")).toBe(false)
		expect(formatTimeOfDay("21:30", "en-US")).toMatch(/^9:30\sPM$/u)
		expect(formatTimeOfDay("21:30", "de-DE")).toBe("21:30")
	})

	it("writes a range once", () => {
		expect(formatRange({ start: "2026-12-01", end: "2026-12-07" }, "en-US")).toMatch(/^Dec 1\s–\s7, 2026$/u)
		expect(formatRange({ start: "2026-12-30", end: "2027-01-02" }, "en-US")).toMatch(/^Dec 30, 2026\s–\sJan 2, 2027$/u)
	})
})

describe("parsing dates", () => {
	const today = "2026-12-02"
	it("reads ISO and timestamps", () => {
		expect(parseDate("2026-03-05")).toBe("2026-03-05")
		expect(parseDate(" 2026-03-05T14:00:00Z ")).toBe("2026-03-05")
		expect(parseDate("2026-02-30")).toBeNull()
	})

	it("reads numbers in the locale's order", () => {
		expect(parseDate("3/5/2026", { locale: "en-US" })).toBe("2026-03-05")
		expect(parseDate("3/5/2026", { locale: "en-GB" })).toBe("2026-05-03")
		expect(parseDate("05.03.2026", { locale: "de-DE" })).toBe("2026-03-05")
		expect(parseDate("5.3.26", { locale: "de-DE" })).toBe("2026-03-05")
		expect(parseDate("3/5", { locale: "en-US", today })).toBe("2026-03-05")
		expect(parseDate("29/02/2028", { locale: "en-GB" })).toBe("2028-02-29")
		expect(parseDate("29/02/2027", { locale: "en-GB" })).toBeNull()
	})

	it("reads month names in English and the locale", () => {
		expect(parseDate("Mar 5, 2026", { locale: "en-US" })).toBe("2026-03-05")
		expect(parseDate("5 March 2026", { locale: "en-GB" })).toBe("2026-03-05")
		expect(parseDate("5. März 2026", { locale: "de-DE" })).toBe("2026-03-05")
		expect(parseDate("december 25th", { locale: "en-US", today })).toBe("2026-12-25")
		expect(parseDate("Fri, Dec 4, 2026", { locale: "en-US" })).toBe("2026-12-04")
	})

	it("reads words relative to today", () => {
		expect(parseDate("today", { today })).toBe(today)
		expect(parseDate("tomorrow", { today })).toBe("2026-12-03")
		expect(parseDate("yesterday", { today })).toBe("2026-12-01")
		// Wednesday: "fri" is this Friday, "next fri" the one after
		expect(parseDate("fri", { today, firstDay: 1 })).toBe("2026-12-04")
		expect(parseDate("next fri", { today, firstDay: 1 })).toBe("2026-12-11")
		expect(parseDate("next mon", { today, firstDay: 1 })).toBe("2026-12-07")
		expect(parseDate("last fri", { today, firstDay: 1 })).toBe("2026-11-27")
		expect(parseDate("in 3 days", { today })).toBe("2026-12-05")
		expect(parseDate("in 2 weeks", { today })).toBe("2026-12-16")
		expect(parseDate("+1m", { today })).toBe("2027-01-02")
		expect(parseDate("2 weeks ago", { today })).toBe("2026-11-18")
		expect(parseDate("end of month", { today })).toBe("2026-12-31")
	})

	it("refuses garbage", () => {
		for (const text of ["", "banana", "13/45/2026", "fri the 13th of nothing", "2026-13-01", "<script>"]) {
			expect(parseDate(text, { locale: "en-US", today }), text).toBeNull()
		}
	})
})

describe("parsing times", () => {
	it("reads the ways people type a time", () => {
		expect(parseTime("930p")).toBe("21:30")
		expect(parseTime("9:30 pm")).toBe("21:30")
		expect(parseTime("21:30")).toBe("21:30")
		expect(parseTime("9p")).toBe("21:00")
		expect(parseTime("12am")).toBe("00:00")
		expect(parseTime("12pm")).toBe("12:00")
		expect(parseTime("0930")).toBe("09:30")
		expect(parseTime("2130")).toBe("21:30")
		expect(parseTime("9.30")).toBe("09:30")
		expect(parseTime("noon")).toBe("12:00")
		expect(parseTime("21h30")).toBe("21:30")
	})

	it("refuses times that don't exist", () => {
		for (const text of ["25:00", "13pm", "9:75", "abc", ""]) expect(parseTime(text), text).toBeNull()
	})

	it("reads a day and a time together", () => {
		const context = { today: "2026-12-02", locale: "en-US", firstDay: 0 }
		expect(parseDateTime("tomorrow 3pm", context)).toEqual({ date: "2026-12-03", time: "15:00" })
		expect(parseDateTime("next fri at 9:30", context)).toEqual({ date: "2026-12-11", time: "09:30" })
		expect(parseDateTime("3pm tomorrow", context)).toEqual({ date: "2026-12-03", time: "15:00" })
		expect(parseDateTime("Mar 5 14:00", context)).toEqual({ date: "2026-03-05", time: "14:00" })
		expect(parseDateTime("2026-03-05T14:00", context)).toEqual({ date: "2026-03-05", time: "14:00" })
		expect(parseDateTime("next fri", context)).toEqual({ date: "2026-12-11", time: null })
	})
})

describe("ranges", () => {
	const today = "2026-12-02"
	it("offers the usual presets", () => {
		const presets = Object.fromEntries(rangePresets(today).map((p) => [p.id, p.range]))
		expect(presets["last-7"]).toEqual({ start: "2026-11-26", end: today })
		expect(presets["last-30"]).toEqual({ start: "2026-11-03", end: today })
		expect(presets["this-month"]).toEqual({ start: "2026-12-01", end: today })
		expect(presets["last-month"]).toEqual({ start: "2026-11-01", end: "2026-11-30" })
		expect(presets["this-quarter"]).toEqual({ start: "2026-10-01", end: today })
		expect(presets["last-quarter"]).toEqual({ start: "2026-07-01", end: "2026-09-30" })
		expect(daysBetween(presets["last-7"]!)).toBe(7)
		expect(presetOf({ start: "2026-11-26", end: today }, today)?.label).toBe("Last 7 days")
		expect(presetOf({ start: "2026-11-25", end: today }, today)).toBeUndefined()
	})

	it("crosses the year boundary", () => {
		const presets = Object.fromEntries(rangePresets("2027-01-03").map((p) => [p.id, p.range]))
		expect(presets["last-7"]).toEqual({ start: "2026-12-28", end: "2027-01-03" })
		expect(presets["last-month"]).toEqual({ start: "2026-12-01", end: "2026-12-31" })
		expect(presets["last-quarter"]).toEqual({ start: "2026-10-01", end: "2026-12-31" })
	})

	it("compares with the period before", () => {
		expect(previousPeriod({ start: "2026-11-26", end: "2026-12-02" })).toEqual({ start: "2026-11-19", end: "2026-11-25" })
		expect(previousPeriod({ start: "2026-11-01", end: "2026-11-30" })).toEqual({ start: "2026-10-01", end: "2026-10-31" })
		expect(previousPeriod({ start: "2026-03-01", end: "2026-03-31" })).toEqual({ start: "2026-02-01", end: "2026-02-28" })
		expect(previousPeriod({ start: "2026-03-01", end: "2026-03-30" })).toEqual({ start: "2026-02-01", end: "2026-02-28" })
	})
})

describe("time zones", () => {
	const winter = instantMillis("2026-01-15T12:00:00Z")!
	const summer = instantMillis("2026-07-15T12:00:00Z")!
	it("reads offsets, which move with daylight saving", () => {
		expect(zoneOffset("Europe/Berlin", winter)).toBe(60)
		expect(zoneOffset("Europe/Berlin", summer)).toBe(120)
		expect(zoneOffset("America/New_York", winter)).toBe(-300)
		expect(zoneOffset("Asia/Kolkata", winter)).toBe(330)
		expect(formatOffset(330)).toBe("UTC+5:30")
		expect(formatOffset(-180)).toBe("UTC−3")
		expect(formatOffset(0)).toBe("UTC")
	})

	it("round-trips instants", () => {
		expect(isoInstant(instantMillis("2026-12-04T08:30:00Z")!)).toBe("2026-12-04T08:30:00.000Z")
		expect(instantMillis("2026-12-04T09:30:00+01:00")).toBe(instantMillis("2026-12-04T08:30:00Z"))
		expect(wallTime(instantMillis("2026-12-31T23:30:00Z")!, "Europe/Berlin")).toEqual({ date: "2027-01-01", time: "00:30" })
	})

	it("moves a skipped time forward and takes the first of a repeated one", () => {
		// New York springs forward at 2:00 on 2026-03-08: 2:30 doesn't happen
		const gap = zonedInstant("2026-03-08", "02:30", "America/New_York")
		expect(gap.gap).toBe(true)
		expect(wallTime(gap.epochMillis, "America/New_York")).toEqual({ date: "2026-03-08", time: "03:30" })
		// and falls back at 2:00 on 2026-11-01: 1:30 happens twice
		const twice = zonedInstant("2026-11-01", "01:30", "America/New_York")
		expect(twice.repeated).toBe(true)
		expect(isoInstant(twice.epochMillis)).toBe("2026-11-01T05:30:00.000Z")
		const plain = zonedInstant("2026-12-04", "09:30", "Europe/Berlin")
		expect(plain).toEqual({ epochMillis: instantMillis("2026-12-04T08:30:00Z"), gap: false, repeated: false })
	})

	it("finds zones by city, abbreviation and offset", () => {
		const zones = describeZones(winter, "en-US")
		expect(searchZones(zones, "berl")[0]?.zone).toBe("Europe/Berlin")
		expect(searchZones(zones, "new york")[0]?.zone).toBe("America/New_York")
		expect(searchZones(zones, "+5:30").map((z) => z.city)).toContain("Kolkata")
		expect(searchZones(zones, "kolk")[0]?.offset).toBe(330)
		expect(searchZones(zones, "utc-3").every((z) => z.offset === -180)).toBe(true)
		expect(searchZones(zones, "sao").map((z) => z.zone)).toContain("America/Sao_Paulo")
		expect(searchZones(zones, "zzzz")).toEqual([])
	})
})

describe("segments", () => {
	const us = segmentsOf("date", "en-US")
	const de = segmentsOf("date", "de-DE")
	it("lays out the parts in the locale's order", () => {
		expect(us.filter((s) => s.kind !== "literal").map((s) => s.kind)).toEqual(["month", "day", "year"])
		expect(de.filter((s) => s.kind !== "literal").map((s) => s.kind)).toEqual(["day", "month", "year"])
		expect(segmentsOf("time", "en-US").filter((s) => s.kind !== "literal").map((s) => s.kind)).toEqual(["hour", "minute", "period"])
		expect(segmentsOf("time", "de-DE").filter((s) => s.kind !== "literal").map((s) => s.kind)).toEqual(["hour", "minute"])
	})

	it("types digits and moves on when a part can't take another", () => {
		let draft = emptyDraft
		let r = type(draft, "month", "", "1", { hour12: true })
		expect(r).toMatchObject({ buffer: "1", advance: false })
		r = type(r.draft, "month", r.buffer, "2", { hour12: true })
		expect(r).toMatchObject({ advance: true })
		expect(r.draft.month).toBe(12)
		r = type(r.draft, "day", "", "4", { hour12: true })
		expect(r).toMatchObject({ advance: true })
		draft = r.draft
		for (const d of "2026") {
			r = type(draft, "year", r.buffer === "" || r.advance ? "" : r.buffer, d, { hour12: true })
			draft = r.draft
		}
		expect(valueOf("date", draft)).toBe("2026-12-04")
	})

	it("reads 13 to 23 as afternoon on a 12-hour clock", () => {
		// "2" may be the start of 20–23
		let r = type(emptyDraft, "hour", "", "2", { hour12: true })
		expect(r.advance).toBe(false)
		r = type(r.draft, "hour", r.buffer, "1", { hour12: true })
		expect(r).toMatchObject({ advance: true, draft: { hour: 9, period: 1 } })
		expect(type(emptyDraft, "hour", "", "3", { hour12: true }).advance).toBe(true)
		r = type(emptyDraft, "hour", "", "1", { hour12: true })
		r = type(r.draft, "hour", r.buffer, "9", { hour12: true })
		expect(r.draft).toMatchObject({ hour: 7, period: 1 })
	})

	it("steps with wrap-around", () => {
		const draft = draftOf("date", "2026-12-31")
		expect(step(draft, "month", 1, {}).month).toBe(1)
		expect(step(draft, "day", 1, {}).day).toBe(1)
		expect(step(emptyDraft, "year", 1, { today: "2026-12-02" }).year).toBe(2026)
		expect(step(draftOf("time", "23:45"), "minute", 1, { minuteStep: 15 }).minute).toBe(0)
	})
})

// a backend's "2026-02-31" is refused where it's read, not by a crash in the picker that draws it
it("the date schemas refuse a day or a time that doesn't exist", () => {
	for (const [schema, real, unreal] of [
		[IsoDate, "2028-02-29", "2026-02-31"],
		[IsoTime, "23:59", "24:60"],
		[IsoDateTime, "2028-02-29T09:30", "2026-02-29T09:30"],
	] as const) {
		expect(Schema.is(schema)(real)).toBe(true)
		expect(Schema.is(schema)(unreal)).toBe(false)
	}
})
