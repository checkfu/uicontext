import { describe, expect, it } from "vitest"
import { type CustomerRequestBook, demandFor, rankByDemand, requestProblem, requestsBy, requestsOn } from "../src/domain/CustomerRequests.ts"

const book: CustomerRequestBook = {
	customers: [
		{ id: "rise", name: "Rise & Crumb", plan: "Shop", revenue: 4_800 },
		{ id: "fern", name: "Fernhill Dental", plan: "Clinic", revenue: 18_000 },
		{ id: "oak", name: "Oakline Physio", plan: "Clinic", revenue: 12_600 },
	],
	requests: [
		{ id: "r1", customer: "rise", record: "recurring", body: "Book Fridays once", author: "Mina", at: "2026-12-01T09:00:00Z" },
		{ id: "r2", customer: "fern", record: "recurring", body: "Hold the next cleaning", author: "Tomas", at: "2026-12-03T09:00:00Z" },
		{ id: "r3", customer: "rise", record: "recurring", body: "Still want it", author: "Mina", at: "2026-12-04T09:00:00Z" },
		{ id: "r4", customer: "oak", record: "sms", body: "Text reminders", author: "Mina", at: "2026-12-02T09:00:00Z" },
		{ id: "r5", customer: "gone", record: "sms", body: "From a customer since removed", author: "Mina", at: "2026-12-05T09:00:00Z" },
	],
}

describe("customer requests", () => {
	it("lists a record's requests newest first, each with its customer, and skips unknown customers", () => {
		expect(requestsOn("recurring", book).map((r) => r.request.id)).toEqual(["r3", "r2", "r1"])
		expect(requestsOn("sms", book).map((r) => r.customer.id)).toEqual(["oak"])
	})

	it("counts each customer once in the demand behind a record", () => {
		expect(demandFor("recurring", book)).toEqual({ requests: 3, customers: 2, revenue: 22_800 })
		expect(demandFor("nothing", book)).toEqual({ requests: 0, customers: 0, revenue: 0 })
	})

	it("gathers what one customer asked for", () => {
		expect(requestsBy("rise", book)).toEqual({ requests: [book.requests[2], book.requests[0]], records: ["recurring"] })
	})

	it("ranks groups by customers, then revenue, then requests, then name", () => {
		const groups = [{ name: "Reminders", requests: ["r4"] }, { name: "Repeat bookings", requests: ["r1", "r2", "r3"] }, { name: "Alone", requests: ["r1"] }]
		expect(rankByDemand(groups, book).map((g) => g.group.name)).toEqual(["Repeat bookings", "Reminders", "Alone"])
	})

	it("says why a request can't be logged", () => {
		expect(requestProblem(null, "x")).toBe("noCustomer")
		expect(requestProblem("rise", "  ")).toBe("noBody")
		expect(requestProblem("rise", "x".repeat(2001))).toBe("tooLong")
		expect(requestProblem("rise", "Book Fridays")).toBeNull()
	})
})
