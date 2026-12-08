import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { RecordLinksMessage, shownLinks } from "../src/RecordLinks.core.ts"
import { normalizeUrl, RecordLinks, RecordLinksEvents, type RecordLinksProps, siteOf, titleOf } from "../src/RecordLinks.ts"
import { renderHtml } from "./kitHarness.ts"

// Links on a record: what counts as an address, what a link is called, and each request's life.

const props: RecordLinksProps = {
	id: "ENG-42",
	can: ["attach", "detach"],
	links: [{ id: "l1", url: "https://code.example/acme/checkout/pull/311", title: "Round each line" }],
}

describe("RecordLinks", () => {
	it("takes an address with or without its scheme, and nothing else", () => {
		expect(normalizeUrl("code.example/acme/app/pull/12")).toBe("https://code.example/acme/app/pull/12")
		expect(normalizeUrl(" http://example.com ")).toBe("http://example.com/")
		expect(normalizeUrl("not a link")).toBeNull()
		expect(normalizeUrl("localhost")).toBeNull()
		expect(normalizeUrl("javascript:alert(1)")).toBeNull()
		expect(siteOf("https://www.design.example/file/k2")).toBe("design.example")
		expect(titleOf({ url: "https://www.design.example/file/k2/" })).toBe("design.example/file/k2")
	})

	it("attaches a link, shows it on its way, and puts it back in the form when refused", () => {
		const s = Story.start(RecordLinks, props)
		s.send(RecordLinksMessage.ClickedAdd())
		s.send(RecordLinksMessage.ChangedUrl({ url: "nope" }))
		s.send(RecordLinksMessage.SubmittedLink())
		expect(s.current.emitted).toEqual([])
		expect(s.current.model.invalid).toBe(true)
		s.send(RecordLinksMessage.ChangedUrl({ url: "design.example/file/k2" }))
		s.send(RecordLinksMessage.ChangedTitle({ title: " Design " }))
		s.send(RecordLinksMessage.SubmittedLink())
		s.emitted(RecordLinksEvents.RequestedAttach({ request: "ENG-42:attach:1", url: "https://design.example/file/k2", title: "Design" }))
		expect(s.current.model.adding).toBe(false)
		expect(shownLinks(props, s.current.model).at(-1)).toMatchObject({ url: "https://design.example/file/k2", pending: true })
		const refusedProps = { ...props, outcome: { _tag: "Refused" as const, request: "ENG-42:attach:1", reason: "That link is already here." } }
		expect(shownLinks(refusedProps, s.current.model)).toEqual(props.links)
		s.props(refusedProps)
		s.send(RecordLinksMessage.ClickedEditAgain())
		expect(s.current.model).toMatchObject({ adding: true, url: "https://design.example/file/k2", title: "Design" })
	})

	it("removes a link at once, and only with `detach`", () => {
		const s = Story.start(RecordLinks, props)
		s.send(RecordLinksMessage.ClickedRemove({ link: "l1" }))
		s.emitted(RecordLinksEvents.RequestedDetach({ request: "ENG-42:detach:1", link: "l1" }))
		expect(shownLinks(props, s.current.model)).toEqual([])
		const reader = Story.start(RecordLinks, { ...props, can: [] })
		reader.send(RecordLinksMessage.ClickedRemove({ link: "l1" }))
		reader.send(RecordLinksMessage.ClickedAdd())
		expect(reader.current.emitted).toEqual([])
		expect(reader.current.model.adding).toBe(false)
	})

	it("renders each link opening in a new tab, with its site and a named Remove", async () => {
		const html = await renderHtml(RecordLinks, props)
		expect(html).toContain('href="https://code.example/acme/checkout/pull/311"')
		expect(html).toContain('target="_blank"')
		expect(html).toContain("code.example")
		expect(html).toContain('aria-label="Remove Round each line"')
		expect(html).toContain("Add link")
	})
})
