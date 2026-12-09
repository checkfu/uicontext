import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { ChannelBrowserMessage, shownChannels } from "../src/ChannelBrowser.core.ts"
import { ChannelBrowser, ChannelBrowserEvents, type ChannelBrowserProps } from "../src/ChannelBrowser.ts"
import { renderHtml } from "./kitHarness.ts"

// Finding a channel and joining it: search, filter, sort, and each join or leave's life.

const props: ChannelBrowserProps = {
	id: "browse",
	can: ["join", "leave", "create"],
	channels: [
		{ id: "general", name: "general", topic: "Company-wide news", members: 58, joined: true, stays: "Everyone is in #general." },
		{ id: "design", name: "design-crit", topic: "Work in progress", members: 14, joined: true },
		{ id: "data", name: "data-science", topic: "Models and notebooks", members: 19, joined: false },
		{ id: "books", name: "book-club", topic: "One book a month, about design", members: 8, joined: false },
	],
}

describe("ChannelBrowser", () => {
	it("searches names before topics, filters, and sorts", () => {
		const s = Story.start(ChannelBrowser, props)
		s.send(ChannelBrowserMessage.UpdatedQuery({ query: "#design" }))
		expect(shownChannels(props, s.current.model).map((c) => c.id)).toEqual(["design", "books"])
		s.send(ChannelBrowserMessage.UpdatedQuery({ query: "" }))
		s.send(ChannelBrowserMessage.PickedFilter({ filter: "other" }))
		expect(shownChannels(props, s.current.model).map((c) => c.id)).toEqual(["books", "data"])
		s.send(ChannelBrowserMessage.PickedSort({ sort: "members" }))
		expect(shownChannels(props, s.current.model).map((c) => c.id)).toEqual(["data", "books"])
	})

	it("keeps archived channels under their own filter, with no Join", async () => {
		const withArchived: ChannelBrowserProps = { ...props, channels: [...props.channels, { id: "offsite", name: "offsite-2026", members: 34, joined: true, archived: true }] }
		const s = Story.start(ChannelBrowser, withArchived)
		expect(shownChannels(withArchived, s.current.model).map((c) => c.id)).not.toContain("offsite")
		s.send(ChannelBrowserMessage.PickedFilter({ filter: "archived" }))
		expect(shownChannels(withArchived, s.current.model).map((c) => c.id)).toEqual(["offsite"])
		s.send(ChannelBrowserMessage.ClickedLeave({ channel: "offsite" }))
		expect(s.current.emitted).toEqual([])
		expect(await renderHtml(ChannelBrowser, withArchived)).toContain(">Archived<")
		expect(await renderHtml(ChannelBrowser, props)).not.toContain(">Archived<")
	})

	it("joins at once, shows it, and puts it back when refused", () => {
		const s = Story.start(ChannelBrowser, props)
		s.send(ChannelBrowserMessage.ClickedJoin({ channel: "data" }))
		s.emitted(ChannelBrowserEvents.RequestedJoin({ request: "browse:join:1", channel: "data" }))
		expect(shownChannels(props, s.current.model).find((c) => c.id === "data")).toMatchObject({ joined: true, pending: true })
		// one at a time
		s.send(ChannelBrowserMessage.ClickedJoin({ channel: "books" }))
		expect(s.current.emitted).toEqual([])
		expect(s.current.model.sent?.channel).toBe("data")
		s.props({ ...props, outcome: { _tag: "Refused", request: "browse:join:1", reason: "It's full." } })
		expect(shownChannels(s.current.props, s.current.model).find((c) => c.id === "data")?.joined).toBe(false)
	})

	it("won't leave a channel everyone stays in, and asks for a new one by the search", () => {
		const s = Story.start(ChannelBrowser, props)
		s.send(ChannelBrowserMessage.ClickedLeave({ channel: "general" }))
		expect(s.current.emitted).toEqual([])
		s.send(ChannelBrowserMessage.ClickedLeave({ channel: "design" }))
		s.emitted(ChannelBrowserEvents.RequestedLeave({ request: "browse:leave:1", channel: "design" }))
		s.send(ChannelBrowserMessage.UpdatedQuery({ query: " #launch-q4 " }))
		s.send(ChannelBrowserMessage.ClickedCreate())
		s.emitted(ChannelBrowserEvents.RequestedCreate({ name: "launch-q4" }))
	})

	it("renders named Join and Leave, and no Leave where the reader stays", async () => {
		const html = await renderHtml(ChannelBrowser, props)
		expect(html).toContain('aria-label="Join #data-science"')
		expect(html).toContain('aria-label="Leave #design-crit"')
		expect(html).not.toContain('aria-label="Leave #general"')
		expect(html).toContain("58 members")
	})
})
