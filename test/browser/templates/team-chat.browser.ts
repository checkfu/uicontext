import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { SampleLatency, SampleOutage } from "../../../src/templates/shared/sample.ts"
import { TeamChat } from "../../../src/templates/team-chat/App.ts"
import { TeamChatRoute } from "../../../src/templates/team-chat/routes.ts"
import { ChatFixture, ChatKeeps } from "../../../src/templates/team-chat/services/Chat.ts"
import { find, mount, until } from "../harness.ts"

// The team chat as a whole app on its in-memory Router, driven with real keys and clicks: switching
// conversations, sending and editing with Up, reacting, replying in a thread and sending it to the
// channel, and the worst case (long names, a crowd, 1,000 messages) at a phone's width.

let dispose = async () => {}
afterEach(() => dispose())

const start = (options: { readonly route?: TeamChatRoute; readonly width?: number; readonly fixture?: "sample" | "worst" | "huge"; readonly outage?: boolean } = {}) => {
	const mounted = mount(TeamChat, options.route === undefined ? {} : { route: options.route }, {
		width: options.width ?? 1280,
		height: 800,
		layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(ChatFixture, options.fixture ?? "sample"), Layer.succeed(ChatKeeps, false), Layer.succeed(SampleOutage, options.outage ?? false)),
	})
	dispose = mounted.dispose
	return mounted.root
}
const text = (root: HTMLElement) => root.textContent ?? ""
/** Waits for `get` to find something, and gives it back. */
const found = async <T>(get: () => T | undefined, what: string): Promise<T> => {
	let value: T | undefined
	await until(() => (value = get()) !== undefined, what)
	return value!
}
const conversation = (id: string) => TeamChatRoute.Conversation({ params: { id } })
/** The prompt to turn on pushes sits over the page's top corner until answered; put it off, as a reader would. */
const putOffPushes = async (root: HTMLElement) => {
	const notNow = await found(() => [...root.querySelectorAll<HTMLButtonElement>('section[aria-labelledby="push-prompt"] button')].find((b) => b.textContent === "Not now"), "the prompt to turn on pushes")
	await userEvent.click(notNow)
	await until(() => root.querySelector('[aria-labelledby="push-prompt"]') === null, "the prompt goes")
}

describe("team chat template", () => {
	it("says so when the conversation and the sidebar can't load, instead of loading forever", async () => {
		const root = start({ route: conversation("design-crit"), outage: true })
		const alerts = () => [...root.querySelectorAll('[role="alert"]')].map((a) => a.textContent ?? "")
		await until(() => alerts().some((a) => a.includes("Couldn’t load this conversation.")) && alerts().some((a) => a.includes("Couldn’t load your conversations.")), "both failures show")
		// no member count until the members load
		expect(root.querySelector('button[aria-label$=" members"], button[aria-label$=" member"]')).toBeNull()
		const retry = [...root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent === "Try again")
		expect(retry).toBeDefined()
		await userEvent.click(retry!)
		await until(() => alerts().some((a) => a.includes("Couldn’t load this conversation.")), "it fails again, and says so again")
	})

	it("opens a conversation at its New line, and walks the list with Alt+Down", async () => {
		const root = start({ route: conversation("design-crit") })
		await until(() => text(root).includes("Can you mock the sticky header"), "design-crit loads")
		expect(root.querySelector('[role="separator"][aria-label="4 new messages"]')).not.toBeNull()
		expect(root.querySelector('li[aria-label*="mentions you"]')).not.toBeNull()
		expect(text(root)).toContain("Seen by")
		await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}")
		await until(() => text(root).includes("Press embargo lifts"), "Alt+Down opens #launch-q3")
	})

	it("opens at the message a link led to, and copies a message's link", async () => {
		const root = start({ route: TeamChatRoute.Conversation({ params: { id: "design-crit" }, search: { m: "design-crit-2" } }) })
		const linked = await found(() => root.querySelector<HTMLElement>('li[aria-current="true"]') ?? undefined, "the linked message is marked")
		await until(() => linked.getBoundingClientRect().top >= 0 && linked.getBoundingClientRect().top < window.innerHeight, "it's in view")
		await userEvent.hover(linked)
		await userEvent.click(linked.querySelector<HTMLButtonElement>('button[aria-label="More actions"]')!)
		await userEvent.click(await found(() => [...linked.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Copy link"), "the menu opens"))
		await until(() => text(root).includes("Link copied.") || text(root).includes("Couldn’t copy the link"), "it says whether the link was copied")
	})

	it("browses channels, joins one from its page, and creates one", async () => {
		const root = start({ route: TeamChatRoute.Channels({ search: {} }) })
		await putOffPushes(root)
		const search = await find<HTMLInputElement>(root, 'input[aria-label="Search channels"]')
		await userEvent.type(search, "data")
		await until(() => text(root).includes("data-science") && !text(root).includes("book-club"), "the search narrows the list")
		await userEvent.click([...root.querySelectorAll<HTMLButtonElement>("li button")].find((b) => b.textContent?.includes("data-science") === true)!)
		const join = await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Join #data-science"), "the channel offers to join")
		expect(root.querySelector('textarea[aria-label="Message #data-science"]')).toBeNull()
		await userEvent.click(join)
		await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message #data-science"]')
		await until(() => root.querySelector('a[href="/c/data-science"]') !== null, "it's in the sidebar")
		await userEvent.click(root.querySelector<HTMLAnchorElement>('a[href="/channels"]')!)
		await userEvent.click(await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Create channel"), "Create channel shows"))
		const name = await find<HTMLInputElement>(document.body, "input#new-channel-name")
		await until(() => document.activeElement === name, "the name has focus")
		await userEvent.type(name, "Launch Q4")
		await until(() => text(document.body).includes("It will be #launch-q4"), "it shows the name it makes")
		await userEvent.click([...name.closest<HTMLElement>('dialog, [role="dialog"]')!.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Create")!)
		await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message #launch-q4"]')
	})

	it("shows a channel's members, adds someone, and leaves it", async () => {
		const root = start({ route: TeamChatRoute.Conversation({ params: { id: "office-lisbon" }, search: {} }) })
		await putOffPushes(root)
		await userEvent.click(await find<HTMLButtonElement>(root, 'button[aria-label="11 members"]'))
		const dialog = await found(() => document.querySelector<HTMLElement>('[role="dialog"]:has(#channel-members), dialog:has(#channel-members)') ?? undefined, "the details open")
		expect(text(dialog)).toContain("Maya Chen (you)")
		await userEvent.click(await find<HTMLInputElement>(dialog, 'input[placeholder="Search by name"]'))
		await userEvent.keyboard("Rosa")
		await userEvent.click(await found(() => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent?.includes("Rosa")), "Rosa is offered"))
		await userEvent.click(await found(() => [...dialog.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Add"), "Add"))
		await until(() => text(dialog).includes("12 members"), "the count goes up")
		await userEvent.click(await found(() => [...dialog.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Leave #office-lisbon"), "Leave"))
		await until(() => root.querySelector('a[href="/c/office-lisbon"]') === null, "it leaves the sidebar")
		await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Join #office-lisbon"), "it can be joined again")
	})

	it("starts a DM from New message, and reopens it rather than making a second", async () => {
		const root = start({ route: TeamChatRoute.Dms() })
		await putOffPushes(root)
		await userEvent.click(await find<HTMLAnchorElement>(root, 'main a[href="/new-message"]'))
		const to = await find<HTMLInputElement>(root, 'input[placeholder="Search by name"]')
		await userEvent.click(to)
		await userEvent.keyboard("Rosa")
		await userEvent.click(await found(() => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent?.includes("Rosa")), "Rosa is offered"))
		await until(() => text(root).includes("Starts a direct message."), "it says what it starts")
		await userEvent.click(await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Start conversation"), "Start"))
		await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message Rosa Alvarez"]')
		await userEvent.click(await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.includes("New message")), "New message"))
		await userEvent.click(await find<HTMLInputElement>(root, 'input[placeholder="Search by name"]'))
		await userEvent.keyboard("Rosa")
		await userEvent.click(await found(() => [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent?.includes("Rosa")), "Rosa is offered again"))
		await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Open conversation"), "it offers the one that exists")
	})

	it("forwards a message to another channel with a note", async () => {
		const root = start({ route: TeamChatRoute.Conversation({ params: { id: "design-crit" }, search: { m: "design-crit-2" } }) })
		const linked = await found(() => root.querySelector<HTMLElement>('li[aria-current="true"]') ?? undefined, "the message loads")
		await userEvent.hover(linked)
		await userEvent.click(linked.querySelector<HTMLButtonElement>('button[aria-label="More actions"]')!)
		await userEvent.click(await found(() => [...linked.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Forward"), "the menu opens"))
		const to = await find<HTMLSelectElement>(document.body, "select#forward-to")
		await until(() => document.activeElement === to, "the destination has focus")
		await userEvent.selectOptions(to, "general")
		await userEvent.type(await find<HTMLTextAreaElement>(document.body, "textarea#forward-note"), "Worth a look")
		const dialog = to.closest<HTMLElement>('dialog, [role="dialog"]')!
		await userEvent.click([...dialog.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Forward")!)
		await until(() => text(root).includes("Forwarded to #general."), "it says where it went")
		await userEvent.click(root.querySelector<HTMLAnchorElement>('a[href="/c/general"]')!)
		const quote = await found(() => root.querySelector<HTMLElement>('blockquote[aria-label="Forwarded from #design-crit"]') ?? undefined, "the forward shows, quoted")
		expect(quote.querySelector("a")?.getAttribute("href")).toBe("/c/design-crit?m=design-crit-2")
	})

	it("sends, edits the last message with Up, and reacts", async () => {
		const root = start({ route: conversation("eng-platform") })
		const field = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message #eng-platform"]')
		await userEvent.click(field)
		await userEvent.keyboard("Retro notes are in the doc{Enter}")
		await until(() => text(root).includes("Retro notes are in the doc"), "the post shows at once")
		await userEvent.keyboard("{ArrowUp}")
		const edit = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Edit message"]')
		expect(edit.value).toBe("Retro notes are in the doc")
		await userEvent.clear(edit)
		await userEvent.keyboard("Retro notes are in the shared doc{Enter}")
		await until(() => text(root).includes("Retro notes are in the shared doc") && text(root).includes("(edited)"), "the edit shows")
		const row = [...root.querySelectorAll("li")].find((li) => li.textContent?.includes("shared doc"))!
		await userEvent.hover(row)
		await userEvent.click(row.querySelector<HTMLButtonElement>('button[aria-label="React with +1"]')!)
		await until(() => row.querySelector('button[aria-label^="👍 1"]') !== null, "the reaction shows")
	})

	it("offers slash commands, sets the topic with /topic, and says why a /rename can't", async () => {
		const root = start({ route: conversation("eng-platform") })
		const field = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message #eng-platform"]')
		await userEvent.click(field)
		await userEvent.keyboard("/to")
		await until(() => text(root).includes("Set the channel's topic"), "the command list shows")
		await userEvent.keyboard("pic Freeze starts Friday{Enter}")
		await until(() => [...root.querySelectorAll('[role="status"]')].some((e) => e.textContent === "Set the topic."), "the topic is set")
		expect(field.value).toBe("")
		await userEvent.keyboard("/rename random{Enter}")
		await until(() => [...root.querySelectorAll('[role="alert"]')].some((e) => e.textContent === "#random already exists."), "the rename is refused")
	})

	it("shows the other person typing in a DM, then their answer", async () => {
		const root = start({ route: conversation("dm-ben") })
		const field = await find<HTMLTextAreaElement>(root, 'textarea[aria-label^="Message"]')
		await userEvent.click(field)
		await userEvent.keyboard("Quick call?{Enter}")
		await until(() => text(root).includes("Ben Okafor is typing"), "Ben types")
		await until(() => text(root).includes("Great, starting one now.") && !text(root).includes("is typing"), "his answer lands, and the typing goes")
	})

	it("replies in a thread and sends the reply to the channel too", async () => {
		const root = start({ route: TeamChatRoute.Thread({ params: { id: "eng-platform", thread: "eng-platform-2" } }) })
		await until(() => text(root).includes("Split done, build #1284 is green"), "the thread loads")
		const reply = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Reply in thread"]')
		await userEvent.click(reply)
		await userEvent.keyboard("Thanks, updating the preview")
		await userEvent.click(await find(root, 'input[type="checkbox"]'))
		await userEvent.click(reply)
		await userEvent.keyboard("{Enter}")
		await until(() => text(root).includes("Replied to a thread:"), "the reply shows in the channel too")
	})

	it("counts conversations on Unreads the way the sidebar does", async () => {
		const root = start({ route: TeamChatRoute.Unreads() })
		await putOffPushes(root)
		const header = await found(() => /(\d+) conversations? · \d+ new messages?/u.exec(text(root)) ?? undefined, "the unreads load")
		const count = `${header[1]} conversation${header[1] === "1" ? "" : "s"}`
		await until(() => root.querySelector('a[href="/unreads"] [aria-label]')?.getAttribute("aria-label") === count, "the sidebar counts the same conversations")
	})

	it("lists followed threads, replies from the list, and marks them all read", async () => {
		const root = start({ route: TeamChatRoute.Threads() })
		await putOffPushes(root)
		await until(() => text(root).includes("2 threads · 3 new replies"), "the followed threads load")
		const reply = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Reply in the thread in #design-crit"]')
		await userEvent.click(reply)
		await userEvent.keyboard("Locking the copy too{Enter}")
		await until(() => text(root).includes("Locking the copy too") && text(root).includes("1 thread · 2 new replies"), "the reply shows and reads its thread")
		await userEvent.click(await found(() => [...root.querySelectorAll("button")].find((b) => b.textContent === "Mark all read"), "Mark all read"))
		await until(() => !text(root).includes(" new repl"), "nothing new is left")
		expect(root.querySelector('a[href="/threads"]')?.textContent).toBe("Threads")
	})

	it("schedules a message from Send's menu, and lists it under Scheduled", async () => {
		const root = start({ route: conversation("general") })
		await userEvent.click(await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message #general"]'))
		await userEvent.keyboard("All-hands moves to 3 PM")
		await userEvent.click(await find(root, 'button[aria-label="Schedule message"]'))
		const tomorrow = await found(() => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((i) => i.textContent?.startsWith("Tomorrow")), "the presets show")
		await userEvent.click(tomorrow)
		await until(() => text(root).includes("1 message scheduled for tomorrow"), "the composer says it's waiting")
		expect((await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message #general"]')).value).toBe("")
		// by role and name, whatever the count beside it says
		await page.getByRole("link", { name: /^Scheduled\b/ }).click()
		await until(() => text(root).includes("All-hands moves to 3 PM"), "it's in the Scheduled list")
	})

	it("opens a channel's canvas and list, and adds an item to the list", async () => {
		const root = start({ route: conversation("launch-q3") })
		await userEvent.click(await found(() => [...root.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === "Canvas"), "the tabs show"))
		await until(() => text(root).includes("Q3 launch plan") && text(root).includes("Stakeholder review"), "the canvas opens")
		await userEvent.keyboard("{ArrowRight}")
		await until(() => text(root).includes("Launch tracker") && text(root).includes("Legal review of the comparison table"), "ArrowRight opens the list")
		await userEvent.click(await found(() => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Add item"), "Add item shows"))
		await userEvent.keyboard("Book the launch room{Enter}")
		await until(() => text(root).includes("Book the launch room") && text(root).includes("8 items"), "the item is added")
	})

	it("answers a mention of an agent in place, and summarizes the channel", async () => {
		const root = start({ route: conversation("sales-deals") })
		await putOffPushes(root)
		await userEvent.click(await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message #sales-deals"]'))
		await userEvent.keyboard("@Scout what discount can a two-year deal get?{Enter}")
		await until(() => text(root).includes("up to 10% off without approval"), "Scout answers in the channel")
		expect(text(root)).toContain("Sources:")
		await userEvent.click(await find(root, 'button[aria-label="Conversation options"]'))
		await userEvent.click(await found(() => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((i) => i.textContent === "Summarize"), "Summarize shows"))
		await until(() => text(root).includes("Summary of #sales-deals") && text(root).includes("Sources"), "the summary opens beside the channel")
	})

	it("joins the huddle from its banner and docks it in the sidebar", async () => {
		const root = start({ route: conversation("design-crit") })
		await until(() => text(root).includes("A huddle is happening"), "the banner shows")
		await userEvent.click(await find(root, '[aria-label="Huddle"] button'))
		await until(() => root.querySelector('section[aria-label="Huddle in #design-crit"]') !== null, "the huddle docks in the sidebar")
		expect(text(root)).not.toContain("A huddle is happening")
	})

	it("holds the worst case at a phone's width", async () => {
		const root = start({ route: conversation("load-test"), width: 320, fixture: "worst" })
		await until(() => text(root).includes("Loading earlier messages"), "the newest page of 1,000 loads")
		// the newest messages back to the New line, 100 back, and no further
		expect(root.querySelectorAll("li[data-anchor]").length).toBeLessThanOrEqual(111)
		expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
		await page.screenshot({ path: "team-chat-worst-320.png" })
		await userEvent.click(await find(root, 'a[aria-label="Back"]'))
		await until(() => text(root).includes("Maximiliana Alexandra Featherstonehaugh-Worthington"), "the list shows the long name")
		expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
	})

	it("opens 50,000 messages at a New line 1,500 back, and keeps it there once they're marked read", async () => {
		const root = start({ route: conversation("firehose"), fixture: "huge" })
		const line = () => root.querySelector('[role="separator"][aria-label$="new messages"]')
		await until(() => line() !== null, "the New line shows")
		// a page from the line and the newest page, nothing between
		expect(root.querySelectorAll("li[data-anchor]").length).toBeLessThanOrEqual(200)
		// opening marks the channel read, and the server then sends only the newest page: the line's page stays
		await new Promise((resolve) => setTimeout(resolve, 1500))
		expect(line()).not.toBeNull()
		expect(root.querySelectorAll("li[data-anchor]").length).toBeLessThanOrEqual(220)
	})

	it("opens a link 49,900 back with the messages around it, loads newer ones on the way down, and jumps to the newest", async () => {
		const root = start({ route: TeamChatRoute.Conversation({ params: { id: "firehose" }, search: { m: "fh-100" } }), fixture: "huge" })
		const rows = () => root.querySelectorAll("li[data-anchor]")
		await until(() => root.querySelector("li[aria-current=true]") !== null, "the linked message shows")
		// the window around the link, not the 49,900 messages since
		expect(rows().length).toBeLessThanOrEqual(200)
		expect(text(root)).toContain("Loading newer messages")
		const viewport = [...root.querySelectorAll<HTMLElement>("[role=region]")].find((r) => r.querySelector("li[aria-current=true]") !== null)!
		const last = () => rows()[rows().length - 1]?.querySelector("[id]")?.id ?? ""
		const before = last()
		viewport.dispatchEvent(new WheelEvent("wheel", { deltaY: 100 }))
		viewport.scrollTop = viewport.scrollHeight
		await until(() => last() !== before, "newer messages load below")
		// the bottom of the window doesn't pull the reader on through the history
		await new Promise((resolve) => setTimeout(resolve, 800))
		expect(rows().length).toBeLessThanOrEqual(260)
		;[...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.includes("Jump to latest"))!.click()
		await until(() => last().includes("fh-50000"), "the newest shows")
		expect(text(root)).not.toContain("Loading newer messages")
	})

	it("opens a 2,000-reply thread at its newest replies, scrolling in its own pane, with no closed menu in the way", async () => {
		const root = start({ route: TeamChatRoute.Thread({ params: { id: "firehose", thread: "fh-49996" }, search: {} }), fixture: "huge" })
		const replies = () => root.querySelectorAll('ol[aria-label="Replies"] li[data-anchor]')
		await until(() => replies().length > 0, "the thread loads")
		expect(text(root)).toContain("2,000 replies")
		expect(replies().length).toBeLessThanOrEqual(110)
		// the replies scroll in the thread's viewport, not the page
		const viewport = root.querySelector<HTMLElement>('[role="region"][aria-label="Thread"]')!
		expect(viewport.scrollHeight).toBeGreaterThan(viewport.clientHeight)
		// a closed message menu takes no space, so it can't catch a click or the wheel over the rows
		const closed = [...root.querySelectorAll<HTMLElement>("li[data-anchor] [popover]")].filter((p) => !p.matches(":popover-open"))
		expect(closed.length).toBeGreaterThan(0)
		expect(closed.filter((p) => getComputedStyle(p).display !== "none").map((p) => p.getAttribute("aria-label"))).toEqual([])
	})

	it("keeps Browse channels off a phone's edges", async () => {
		const root = start({ route: TeamChatRoute.Channels({ search: {} }), width: 390 })
		const search = await found(() => root.querySelector<HTMLInputElement>('input[placeholder="Search channels"]') ?? undefined, "the channel search shows")
		const edge = root.getBoundingClientRect()
		const box = search.getBoundingClientRect()
		expect(box.left - edge.left).toBeGreaterThanOrEqual(16)
		expect(edge.right - box.right).toBeGreaterThanOrEqual(16)
	})
})
