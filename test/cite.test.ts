import { describe, expect, it } from "vitest"
import { Attribution, attributionText } from "../src/Attribution.ts"
import { CiteChip, CitedProse, CiteList, splitCitations } from "../src/Cite.ts"
import { serverHtml } from "./kit-harness.ts"

const forecast = { id: "s1", label: "1", title: "Q3 forecast.xlsx", source: "Drive", href: "/files/q3", kind: "file" }
const email = { id: "s2", label: "2", title: "Ana's email", source: "Mail", kind: "email" }
const gone = { id: "s3", label: "3", title: "Old notes", unavailable: true }

describe("K-CITE", () => {
	it("splits [n] markers that name a citation, and leaves the rest as text", () => {
		expect(splitCitations("Up 12% [1], down [2]; see [9].", [forecast, email])).toEqual([
			"Up 12% ",
			forecast,
			", down ",
			email,
			"; see [9].",
		])
	})

	it("renders a link with a full accessible name, a button for the app, and plain text when gone", async () => {
		const html = await serverHtml((h) => [
			CiteChip(h, forecast),
			CiteChip(h, email, { onOpen: () => undefined as never }),
			CiteChip(h, gone),
		])
		expect(html).toMatch(/<a [^>]*href="\/files\/q3"[^>]*aria-label="Source 1: Q3 forecast.xlsx \(Drive\)"/u)
		expect(html).toMatch(/<button [^>]*type="button"[^>]*aria-label="Source 2: Ana's email \(Mail\)"/u)
		expect(html).toMatch(/<span [^>]*aria-label="Source 3: Old notes, no longer available"/u)
	})

	it("turns markers in Markdown into chips, inside the rendered elements", async () => {
		const html = await serverHtml((h) =>
			CitedProse(h, "Revenue **grew** 12% [1].\n\n- churn fell [2]", [forecast, email]),
		)
		expect(html).toContain("<strong>grew</strong>")
		expect(html).toMatch(/<p[^>]*>.*aria-label="Source 1/u)
		expect(html).toMatch(/<li[^>]*>.*aria-label="Source 2/u)
		expect(html).not.toContain("[1]")
	})

	it("lists sources in order", async () => {
		const html = await serverHtml((h) => CiteList(h, { citations: [forecast, email] }))
		expect(html).toMatch(/<ol [^>]*aria-label="Sources"/u)
		expect(html.indexOf("Q3 forecast")).toBeLessThan(html.indexOf("Ana's email"))
	})
})

describe("K-ATTRIB", () => {
	const agent = { id: "a1", name: "Scout", kind: "agent" as const }
	const ana = { id: "u1", name: "Ana", kind: "person" as const }
	const ben = { id: "u2", name: "Ben", kind: "person" as const }

	it("says who acted, for whom, through what, and who approved", () => {
		expect(attributionText({ action: "Sent", actor: agent, onBehalfOf: ana, via: "#support", approvedBy: ben })).toBe(
			"Sent by Scout on behalf of Ana via #support, approved by Ben",
		)
		expect(attributionText({ actor: ana })).toBe("Ana")
	})

	it("renders the line with a time element, and a compact mark named by the sentence", async () => {
		const html = await serverHtml((h) => [
			Attribution(h, { action: "Posted", actor: agent, onBehalfOf: ana, at: "2026-11-29T10:00:00Z", href: "/t/1" }),
			Attribution(h, { actor: agent, onBehalfOf: ana, iconOnly: true }),
		])
		expect(html).toContain('datetime="2026-11-29T10:00:00Z"')
		expect(html).toContain('href="/t/1"')
		expect(html).toMatch(/role="img"[^>]*aria-label="Scout on behalf of Ana"/u)
	})

	it("formats the time in the given locale and time zone", async () => {
		const html = await serverHtml((h) => [
			Attribution(h, { actor: agent, at: "2026-11-29T23:30:00Z", locale: "en-US", timeZone: "Asia/Tokyo" }),
		])
		expect(html).toContain("Nov 30, 2026")
	})
})
