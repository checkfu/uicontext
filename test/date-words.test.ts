import { describe, expect, it } from "vitest"
import { dateMentions, isoDay, readReminder, readWhen } from "../src/domain/DateWords.ts"
import { fieldTrigger, menuItems } from "../src/Editor.core.ts"

// Tuesday, Dec 8 2026, 2:30 PM in the reader's own zone
const now = new Date(2026, 11, 8, 14, 30)
const dayOf = (text: string) => {
	const when = readWhen(text, now)
	return when === null ? null : isoDay(when.at)
}

describe("dates in plain words", () => {
	it("reads days relative to today", () => {
		expect(dayOf("today")).toBe("2026-12-08")
		expect(dayOf("Tomorrow")).toBe("2026-12-09")
		expect(dayOf("yesterday")).toBe("2026-12-07")
		expect(dayOf("in 3 days")).toBe("2026-12-11")
		expect(dayOf("2 weeks from now")).toBe("2026-12-22")
		expect(dayOf("in a month")).toBe("2027-01-08")
		expect(dayOf("next week")).toBe("2026-12-14")
		expect(dayOf("end of week")).toBe("2026-12-11")
		expect(dayOf("end of month")).toBe("2026-12-31")
	})

	it("reads weekdays: the coming one, and next week's after next", () => {
		expect(dayOf("friday")).toBe("2026-12-11")
		expect(dayOf("fri")).toBe("2026-12-11")
		expect(dayOf("next friday")).toBe("2026-12-18")
		expect(dayOf("tuesday")).toBe("2026-12-15")
		expect(dayOf("next monday")).toBe("2026-12-14")
	})

	it("reads calendar dates, rolling a passed day without a year to next year", () => {
		expect(dayOf("dec 25")).toBe("2026-12-25")
		expect(dayOf("25th december")).toBe("2026-12-25")
		expect(dayOf("Mar 3, 2028")).toBe("2028-03-03")
		expect(dayOf("12/1")).toBe("2027-12-01")
		expect(dayOf("2026-12-24")).toBe("2026-12-24")
		expect(dayOf("feb 30")).toBeNull()
		expect(dayOf("lunch with ana")).toBeNull()
	})

	it("reads times of day, alone or with a day", () => {
		expect(readWhen("tomorrow 3pm", now)).toEqual({ at: new Date(2026, 11, 9, 15, 0), hasTime: true })
		expect(readWhen("fri at 9:30", now)).toEqual({ at: new Date(2026, 11, 11, 9, 30), hasTime: true })
		expect(readWhen("noon", now)).toEqual({ at: new Date(2026, 11, 9, 12, 0), hasTime: true })
		expect(readWhen("5pm", now)).toEqual({ at: new Date(2026, 11, 8, 17, 0), hasTime: true })
		expect(readWhen("in 2 hours", now)).toEqual({ at: new Date(2026, 11, 8, 16, 30), hasTime: true })
		expect(readWhen("13pm", now)).toBeNull()
	})

	it("offers a date for the words typed, reminders ahead only, and suggestions for a start", () => {
		expect(dateMentions("next friday", now).map((o) => [o.kind, o.id])).toEqual([["date", "2026-12-18"]])
		expect(dateMentions("remind me tomorrow 9am", now, { reminders: true }).map((o) => [o.kind, o.id])).toEqual([["reminder", new Date(2026, 11, 9, 9).toISOString()]])
		expect(dateMentions("remind me yesterday", now, { reminders: true })).toEqual([])
		expect(dateMentions("remind me tomorrow", now)).toEqual([])
		expect(dateMentions("", now).map((o) => o.detail)).toEqual(["today", "tomorrow", "next week"])
		expect(dateMentions("tomo", now).map((o) => o.id)).toEqual(["2026-12-09"])
		expect(dateMentions("ana", now)).toEqual([])
	})
})

describe("the editor's date mentions", () => {
	const props = { id: "e", label: "Body", blocks: [], mentions: true, mentionOptions: [{ kind: "person", id: "ana", label: "Ana Ruiz" }], dates: { now: now.toISOString() } }

	it("puts the date the words name first, and keeps people first while nothing is typed", () => {
		const trigger = { kind: "mention" as const, block: "b", from: 0, query: "next fri" }
		expect(menuItems(props, trigger).map((i) => i.key)).toEqual(["date:2026-12-18"])
		expect(menuItems(props, { ...trigger, query: "" }).map((i) => i.key)).toEqual(["person:ana", "date:2026-12-08", "date:2026-12-09", "date:2026-12-14"])
	})

	it("lets `@` take a few words on a phone, and `/` one", () => {
		const block = { id: "b", type: "paragraph" as const, content: [] }
		expect(fieldTrigger(block, "due @next friday", 16, [], true)?.query).toBe("next friday")
		expect(fieldTrigger(block, "see /hea", 8, [], true)?.query).toBe("hea")
		expect(fieldTrigger(block, "see /hea ding", 13, [], true)).toBeNull()
	})
})

describe("reminders in plain words", () => {
	it("splits what from when, whichever comes first", () => {
		expect(readReminder("me to review the deck tomorrow at 9am", now)).toEqual({ what: "review the deck", when: { at: new Date(2026, 11, 9, 9, 0), hasTime: true } })
		expect(readReminder("in 20 minutes check the build", now)).toEqual({ what: "check the build", when: { at: new Date(2026, 11, 8, 14, 50), hasTime: true } })
		expect(readReminder("me on friday to call Sam", now)?.what).toBe("call Sam")
		expect(readReminder("call Sam on friday", now)?.when.at).toEqual(new Date(2026, 11, 11, 9, 0))
	})

	it("needs a time to come and something to remind of", () => {
		expect(readReminder("me to call Sam", now)).toBeNull()
		expect(readReminder("me tomorrow", now)).toBeNull()
		expect(readReminder("call Sam yesterday", now)).toBeNull()
	})
})

describe("the dates the @ menu suggests", () => {
	it("offers each day once, on a Sunday, when tomorrow is also next week's Monday", () => {
		const sunday = new Date(2026, 11, 20, 10, 0)
		for (const query of ["", "t", "ne"]) {
			const ids = dateMentions(query, sunday, { reminders: true }).map((each) => `${each.kind}:${each.id}`)
			expect(ids).toEqual([...new Set(ids)])
		}
	})
})
