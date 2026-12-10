import { Effect, Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { AgentStudio } from "../../../src/templates/agent-studio/App.ts"
import { StudioRoute, workspaceRoute } from "../../../src/templates/agent-studio/routes.ts"
import { models, setModels } from "../../../src/templates/agent-studio/domain/Workspace.ts"
import { SampleConnectHref, Workspaces, WorkspacesBackend, WorkspacesFixture } from "../../../src/templates/agent-studio/services/Workspaces.ts"
import { SampleLatency, SampleOutage } from "../../../src/templates/shared/sample.ts"
import { find, mount, spokenName, until } from "../harness.ts"

// The agent studio as a whole app on its in-memory Router: the sidebar opens workspaces and moves
// between them with Alt+arrows, a new workspace starts from the keyboard, a line comment goes back
// to the agent and comes back answered, a pull request opens and merges, and a phone shows one
// screen at a time.

let dispose = async () => {}
afterEach(() => dispose())

const start = (route?: StudioRoute, width = 1440, outage = false) => {
	const mounted = mount(AgentStudio, route === undefined ? {} : { route }, { width, height: 900, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(SampleOutage, outage)) })
	dispose = mounted.dispose
	return mounted.root
}
const text = (root: HTMLElement) => root.textContent ?? ""
const heading = (root: HTMLElement) => root.querySelector("main h1")?.textContent ?? ""

/** The New workspace agent picker's button text: the model, its effort and fast mode. */
const agentPickerText = (root: ParentNode) =>
	[...root.querySelectorAll<HTMLButtonElement>('form[aria-label="New workspace"] button[aria-haspopup]')].map((b) => b.textContent?.trim() ?? "").find((t) => t.startsWith("Quill")) ?? null

describe("agent studio template", () => {
	it("says so when workspaces can't load, instead of loading forever", async () => {
		const root = start(undefined, 1440, true)
		await until(() => root.querySelector('[role="alert"]')?.textContent?.includes("load your workspaces") === true, "the failure shows")
		expect(text(root)).toContain("What should an agent work on?")
		const retry = [...root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent === "Try again")
		expect(retry).toBeDefined()
		await userEvent.click(retry!)
		await until(() => root.querySelector('[role="alert"]') !== null, "it fails again, and says so again")
	})

	it("says a workspace couldn't load, rather than that it doesn't exist", async () => {
		const root = start(workspaceRoute("webhook-retries"), 1440, true)
		await until(() => root.querySelector('main [role="alert"]')?.textContent?.includes("load this workspace") === true, "the failure shows")
		expect(text(root)).not.toContain("doesn’t exist")
	})

	it("lists workspaces by repository and moves between them with Alt+arrows", async () => {
		const root = start()
		await until(() => text(root).includes("fieldwork/api"), "the workspaces load")
		await userEvent.click(await find(root, 'nav a[href="/w/audit-export"]'))
		await until(() => heading(root) === "Export the audit log as CSV", "the workspace opens")
		expect(root.querySelector('a[href="/w/audit-export"]')?.getAttribute("aria-current")).toBe("page")
		await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}")
		await until(() => heading(root) === "Paginate the invoices table", "Alt+Down opens the next one down the list: the first in your section")
		await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}")
		await until(() => heading(root) === "Export the audit log as CSV", "Alt+Up goes back")
	})

	it("starts a workspace from the keyboard and the agent works in it", async () => {
		const root = start()
		await until(() => text(root).includes("What should an agent work on?"), "home loads")
		// Home's field takes focus only if the document hasn't autofocused anything yet, which
		// depends on the tests before; step out of it either way, as a person reaching for "n" would
		await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
		await userEvent.click(root.querySelector("h1")!)
		await userEvent.keyboard("n")
		const task = await find<HTMLTextAreaElement>(document.body, '[role="dialog"] textarea[aria-label="What should the agent work on?"]')
		await userEvent.type(task, "add a health check for the queue")
		await userEvent.keyboard("{Enter}")
		await until(() => heading(root) === "Add a health check for the queue", "the new workspace opens, titled")
		await until(() => text(root).includes("Review the diff, leave comments"), "the agent finishes")
		expect(text(root)).toContain("Edited 2 files")
	})

	it("keeps the task's field focused while it creates, so a key typed meanwhile starts nothing", async () => {
		const mounted = mount(AgentStudio, {}, { width: 1440, height: 900, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 400), Layer.succeed(SampleOutage, false)) })
		dispose = mounted.dispose
		const root = mounted.root
		const task = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="What should the agent work on?"]')
		await userEvent.type(task, "Add a health check for the queue")
		await userEvent.keyboard("{Enter}")
		await until(() => text(root).includes("Creating…"), "it creates")
		expect(document.activeElement).toBe(task)
		// "n" would open New workspace, were the field to lose focus
		await userEvent.keyboard("n")
		expect(document.querySelector('[role="dialog"] textarea')).toBeNull()
		expect(task.value).toBe("Add a health check for the queue")
		await until(() => heading(root) === "Add a health check for the queue", "the new workspace opens")
	})

	it("gives queued messages back to the composer when you stop the agent", async () => {
		const mounted = mount(AgentStudio, { route: workspaceRoute("invoices-paging") }, { width: 1440, height: 900, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 200), Layer.succeed(SampleOutage, false)) })
		dispose = mounted.dispose
		const root = mounted.root
		const field = () => find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message the agent"]')
		await userEvent.click(await field())
		await userEvent.keyboard("Tidy the header{Enter}")
		const stopButton = () => [...root.querySelectorAll("button")].find((b) => b.textContent === "Stop")
		await until(() => stopButton() !== undefined, "the agent works")
		await userEvent.keyboard("And the nav{Enter}")
		await until(() => text(root).includes("Queued: And the nav"), "the message waits for the turn")
		await userEvent.keyboard("and the footer")
		await userEvent.click(stopButton()!)
		await until(() => !text(root).includes("Queued: And the nav"), "the queue empties")
		const back = await field()
		await until(() => back.value === "And the nav\n\nand the footer", "what waited is back in the field, with what was typed")
	})

	it("puts a message sent before answering the agent back in the field", async () => {
		const mounted = mount(AgentStudio, { route: workspaceRoute("audit-export") }, { width: 1440, height: 900, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 50), Layer.succeed(SampleOutage, false)) })
		dispose = mounted.dispose
		const root = mounted.root
		const field = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message the agent"]')
		await userEvent.click(field)
		await userEvent.keyboard("Add a test for an empty log{Enter}")
		await until(() => text(root).includes("Answer the agent’s question first."), "the send is refused")
		await until(() => root.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message the agent"]')?.value === "Add a test for an empty log", "the message is back in the field")
	})

	it("stands the draft pull request switch off from Create", async () => {
		const root = start()
		const createButton = () => [...root.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Create"))
		await until(() => createButton() !== undefined && root.querySelector('[role="switch"]') !== null, "Create and the switch show")
		const create = createButton()!
		const draft = root.querySelector<HTMLElement>('[role="switch"]')!
		const label = draft.closest("label") ?? draft.parentElement!
		expect(create.getBoundingClientRect().left - label.getBoundingClientRect().right).toBeGreaterThanOrEqual(12)
	})

	it("sends a line comment to the agent, which answers it", async () => {
		const root = start(workspaceRoute("webhook-retries", "changes"))
		const add = await find<HTMLButtonElement>(root, '[aria-label="src/webhooks/send.ts"] button[aria-label="Comment on line 5"]')
		await userEvent.click(add)
		const box = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Comment"]')
		await userEvent.type(box, "Log each retry")
		await userEvent.click([...root.querySelectorAll("button")].find((b) => b.textContent === "Add comment")!)
		await until(() => text(root).includes("not sent yet"), "the draft waits in the review bar")
		const send = [...root.querySelectorAll("button")].find((b) => spokenName(b) === "Send to agent")!
		await userEvent.click(send)
		await until(() => text(root).includes("Addressed your comment"), "the agent answers")
		// the thread's marker goes quiet; opened, it shows the agent's answer
		await userEvent.click(await find(root, 'button[aria-label="1 comment on line 5, resolved"]'))
		await until(() => text(root).includes("Done: changed line 5 of send.ts"), "the thread shows the answer")
	})

	it("merges a ready pull request", async () => {
		const root = start(workspaceRoute("webhook-retries"))
		await until(() => heading(root) === "Retry webhook deliveries", "the workspace loads")
		const merge = [...root.querySelectorAll("button")].find((b) => spokenName(b) === "Merge")!
		await userEvent.click(merge)
		await until(() => text(root).includes("Merged #509"), "the row says merged")
	})

	it("shows one screen at a time on a phone", async () => {
		const root = start(undefined, 390)
		await until(() => heading(root) === "What should an agent work on?", "home takes the screen")
		// the sidebar is a drawer, shut until asked for
		expect(getComputedStyle(root.querySelector('aside[data-shell-region="sidebar"]')!).display).toBe("none")
		await userEvent.click(await find(root, 'main a[href="/w/dark-mode"]'))
		await until(() => heading(root) === "Dark mode for settings", "the workspace takes the screen")
		expect(root.querySelector('main a[aria-label="All workspaces"]')?.getAttribute("href")).toBe("/")
	})

	it("leads a phone's other pages back home from their header row", async () => {
		const root = start(StudioRoute.Usage(), 390)
		await until(() => heading(root) === "Usage", "usage opens")
		// the header's back link stands where the sidebar's button would
		const back = await find<HTMLAnchorElement>(root, 'main header a[aria-label="All workspaces"]')
		expect(getComputedStyle(back).display).not.toBe("none")
		expect(root.querySelector('main header button[popovertarget]')).toBeNull()
		await userEvent.click(back)
		await until(() => heading(root) === "What should an agent work on?", "home takes the screen")
		// home's row opens the drawer instead
		expect(root.querySelector('main header button[popovertarget]')).not.toBeNull()
	})

	it("gives a phone's workspace screen to the conversation", async () => {
		const root = start(workspaceRoute("dark-mode"), 390)
		await until(() => heading(root) === "Dark mode for settings", "the workspace opens")
		const log = await find(root, '[aria-label="Conversation with the agent"]')
		// one chat: no tab strip; the branch's steps and the panes are in the header's menu
		expect(root.querySelector('[role="tablist"][aria-label="Chats"]')).toBeNull()
		expect(root.querySelector('[role="group"][aria-label*="into main"]')).toBeNull()
		expect(root.querySelector('nav[aria-label="Panes"]')).toBeNull()
		// the running plan folds to its line, and the composer rests as one
		expect(root.querySelector<HTMLDetailsElement>('details[aria-label="The agent’s plan"]')!.open).toBe(false)
		const form = root.querySelector<HTMLFormElement>('form[aria-label="Message the agent"]')!
		expect(getComputedStyle(form).flexDirection).toBe("row")
		expect(log.getBoundingClientRect().height).toBeGreaterThan(500)
		// a tap in the field brings its tools back
		await userEvent.click(root.querySelector('textarea[aria-label="Message the agent"]')!)
		await until(() => getComputedStyle(form).flexDirection === "column", "the composer opens")
		await userEvent.click(root.querySelector('button[aria-label="Workspace"]')!)
		await userEvent.click([...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((i) => i.textContent?.startsWith("Changes"))!)
		await until(() => root.querySelector('section[aria-label="Changes"]') !== null, "the menu opens Changes")
	})

	it("shows not-found pages", async () => {
		const root = start(workspaceRoute("nope"))
		await until(() => text(root).includes("This workspace doesn’t exist"), "the workspace is missing")
		await dispose()
		const parsed = StudioRoute.parse("/nowhere/at/all")
		if (parsed._tag === "None") throw new Error("The catch-all route parses every path.")
		const other = start(parsed.value)
		await until(() => text(other).includes("Page not found"), "the not-found page shows")
	})
})

describe("agent studio template: workspace", () => {
	const button = (root: HTMLElement, label: string) => [...root.querySelectorAll("button")].find((b) => spokenName(b) === label || b.textContent?.trim() === label)
	const composer = (root: HTMLElement) => find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message the agent"]')

	it("offers the repository's slash commands as you type a slash in the composer", async () => {
		const root = start(workspaceRoute("webhook-retries"))
		await until(() => heading(root) === "Retry webhook deliveries", "the workspace loads")
		const box = await composer(root)
		await userEvent.type(box, "/re")
		await until(() => [...document.querySelectorAll('[role="option"]')].some((o) => o.textContent?.includes("review")), "the slash menu lists /review")
		expect([...document.querySelectorAll('[role="option"]')].some((o) => o.textContent?.includes("tests"))).toBe(false)
	})

	it("searches branches in New workspace and opens the pull request as a draft when asked", async () => {
		const root = start()
		await until(() => text(root).includes("What should an agent work on?"), "home loads")
		// the home's own field has focus, so N would type into it: open the dialog from the sidebar
		root.querySelector<HTMLButtonElement>('button[aria-keyshortcuts="N"]')!.click()
		const task = await find<HTMLTextAreaElement>(document.body, '[role="dialog"] textarea[aria-label="What should the agent work on?"]')
		const trigger = await find<HTMLButtonElement>(document.body, '[role="dialog"] button[aria-label$=": start from branch"]')
		await userEvent.click(trigger)
		const search = await find<HTMLInputElement>(document.body, 'input[aria-label="Find a branch"]')
		await userEvent.type(search, "zzz-none")
		await until(() => document.body.textContent?.includes("No branch matches") === true, "an unmatched search says so")
		// the dialog also has Fast mode; pick the draft switch by its label
		const draftSwitch = () => [...document.querySelectorAll('[role="dialog"] label')].find((l) => l.textContent?.includes("Draft pull request"))?.querySelector('[role="switch"]')
		await until(() => draftSwitch() != null, "the draft switch shows")
		expect(draftSwitch()!.getAttribute("aria-checked")).toBe("true")
		await userEvent.keyboard("{Escape}")
		await userEvent.type(task, "Add a health check for the queue")
		await userEvent.keyboard("{Enter}")
		await until(() => heading(root) === "Add a health check for the queue", "the new workspace opens")
	})

	it("quotes an answer into the next message, and branches a new chat from a turn", async () => {
		const root = start(workspaceRoute("webhook-retries"))
		await until(() => heading(root) === "Retry webhook deliveries", "the workspace loads")
		const quote = await find<HTMLButtonElement>(root, 'button[aria-label="Quote in a reply"]')
		quote.click()
		await until(() => root.querySelector('ul[aria-label="Quoted in this message"]')?.textContent?.includes("retries up to") === true, "the first answer waits as a quote")
		const branches = root.querySelectorAll('button[aria-label="Branch from here"]')
		;(branches[branches.length - 1] as HTMLButtonElement).click()
		await until(() => root.querySelector('[role="tab"][aria-selected="true"]')?.textContent === "Chat branch", "the branch opens as its own chat")
		expect(text(root)).toContain("Opened #509")
	})

	it("opens a second chat in the workspace, talks to its agent, switches back, and closes it", async () => {
		const root = start(workspaceRoute("webhook-retries"))
		await until(() => heading(root) === "Retry webhook deliveries", "the workspace loads")
		const first = root.querySelector('[role="tab"][aria-selected="true"]')?.textContent
		expect(first).toBe("Chat")
		await userEvent.click(button(root, "New chat")!)
		await until(() => root.querySelector('[role="tab"][aria-selected="true"]')?.textContent === "Chat 2", "the new chat opens")
		expect(text(root)).toContain("A new chat")
		await userEvent.click(button(root, "Ask")!)
		await userEvent.type(await composer(root), "Where is the retry delay set?")
		await userEvent.keyboard("{Enter}")
		await until(() => text(root).includes("comes down to"), "the second chat's agent answers")
		expect(text(root)).not.toContain("Add retries with backoff")
		await userEvent.click([...root.querySelectorAll('[role="tab"]')].find((t) => t.textContent === "Chat")!)
		await until(() => !text(root).includes("Where is the retry delay set?"), "the first chat shows its own turns")
		await userEvent.click([...root.querySelectorAll('[role="tab"]')].find((t) => t.textContent === "Chat 2")!)
		await until(() => text(root).includes("Where is the retry delay set?"), "the second chat kept its turn")
		await userEvent.click(button(root, "Close Chat 2")!)
		// the changes pane's Files and Commits are tabs too; count the chats
		await until(() => [...root.querySelectorAll('[role="tab"]')].filter((t) => t.textContent?.startsWith("Chat") === true).length === 1, "the chat closes")
		expect(root.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Chat")
	})

	it("mentions a file with @, sends it, and opens it in the file viewer from the message", async () => {
		const root = start(workspaceRoute("webhook-retries"))
		const field = await composer(root)
		await userEvent.click(field)
		await userEvent.keyboard("Why is @serv")
		await until(() => document.querySelector('[role="listbox"][aria-label="Files"]')?.textContent?.includes("src/server.ts") === true, "@ offers the repository's files")
		await userEvent.keyboard("{Enter}")
		await until(() => field.value === "Why is @src/server.ts ", "the path fills in")
		await userEvent.keyboard("slow?{Enter}")
		const chip = await find<HTMLButtonElement>(root, 'button[title="Open src/server.ts"]')
		expect(chip.textContent).toBe("@src/server.ts")
		// wait for the turn to end: while the agent works the file opens read-only, after it in the editor
		await until(() => field.placeholder === "Tell the agent what to do next…", "the agent finishes")
		await userEvent.click(chip)
		// the file viewer shows a file the agent never touched, read from the worktree
		await until(() => root.querySelector('[aria-current="page"][href*="pane=files"]') !== null, "the Files pane opens")
		await until(() => (root.querySelector('[aria-label="Files"] [aria-selected="true"], [aria-label="Files"] [aria-current="true"]')?.textContent ?? "").includes("server.ts"), "the tree selects it")
		const editor = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Contents of src/server.ts"]')
		await until(() => editor.value.startsWith("// src/server.ts"), "its text shows in the editor")
	})

	it("attaches a file to a message; the turn carries it", async () => {
		const root = start(workspaceRoute("webhook-retries"))
		const field = await composer(root)
		const input = await find<HTMLInputElement>(root, 'input[type="file"][aria-label="Attach files"]')
		await userEvent.upload(input, new File(["GET /hooks 503\nGET /hooks 503"], "trace.log", { type: "text/plain" }))
		await until(() => root.querySelector('[aria-label="Attached files"]')?.textContent?.includes("trace.log") === true, "the file shows in the composer")
		await userEvent.type(field, "These 503s keep coming")
		await userEvent.keyboard("{Enter}")
		const link = await find<HTMLAnchorElement>(root, 'a[title="Open trace.log"]')
		expect(link.href.startsWith("blob:")).toBe(true)
		// once the turn ends its calls fold into one line; unfolded, the file is the first thing the agent opened
		const turn = () => [...root.querySelectorAll("article")].find((a) => a.getAttribute("aria-label") === "Turn: These 503s keep coming")
		await until(() => turn()?.textContent?.includes("Review the diff") === true, "the agent finishes")
		await userEvent.click([...turn()!.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Read") === true)!)
		await until(() => turn()?.textContent?.includes("Looked at trace.log") === true, "the agent opened it first")
	})

	it("edits the pull request's title and description", async () => {
		const root = start(workspaceRoute("webhook-retries", "checks"))
		await userEvent.click(await find(root, 'button[aria-label="Edit title and description"]'))
		const title = await find<HTMLInputElement>(root, 'input[aria-label="Title"]')
		await userEvent.clear(title)
		await userEvent.type(title, "Retry webhook deliveries with backoff")
		const body = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Description"]')
		await userEvent.clear(body)
		await userEvent.type(body, "Retries a 503 three times.")
		await userEvent.click(button(root, "Save")!)
		await until(() => root.querySelector("h2")?.textContent?.startsWith("Retry webhook deliveries with backoff") === true, "the new title shows")
		expect(text(root)).toContain("Retries a 503 three times.")
		expect(root.querySelector('input[aria-label="Title"]')).toBeNull()
	})

	it("runs an AI review whose comments land on the diff as drafts", async () => {
		const root = start(workspaceRoute("webhook-retries", "changes"))
		await userEvent.click(await vi_find(root, "Review with AI"))
		await until(() => text(root).includes("to look at"), "the review finishes")
		await until(() => text(root).includes("not sent yet") || root.querySelector('button[aria-label*="comment"]') !== null, "its comments are on the diff")
		expect(button(root, "Review again")).toBeDefined()
		expect(button(root, "Send to agent")).toBeDefined()
	})

	it("renames the workspace from its header; Escape leaves the name as it was", async () => {
		const root = start(workspaceRoute("webhook-retries"))
		await until(() => heading(root) !== "", "the workspace opens")
		const before = heading(root)
		await userEvent.click(await find(root, 'button[aria-label="Rename workspace"]'))
		const field = await find<HTMLInputElement>(root, 'input[aria-label="Workspace name"]')
		expect(field.value).toBe(before)
		expect(document.activeElement).toBe(field)
		await userEvent.keyboard("{Escape}")
		await until(() => root.querySelector('input[aria-label="Workspace name"]') === null, "Escape closes the field")
		expect(heading(root)).toBe(before)
		await userEvent.click(await find(root, 'button[aria-label="Rename workspace"]'))
		const again = await find<HTMLInputElement>(root, 'input[aria-label="Workspace name"]')
		await userEvent.clear(again)
		await userEvent.keyboard("{Enter}")
		await until(() => text(root).includes("A workspace needs a name."), "an empty name is refused")
		await userEvent.type(again, "Retry webhooks with backoff{Enter}")
		await until(() => heading(root) === "Retry webhooks with backoff", "the new name shows on the header")
		await until(() => [...root.querySelectorAll("aside a")].some((a) => a.textContent?.includes("Retry webhooks with backoff") === true), "and in the sidebar")
	})

	it("pins the agent's plan above the composer while it works, then folds it to a count", async () => {
		// at the sample's own pace, so the seeded turn is still running
		const mounted = mount(AgentStudio, { route: workspaceRoute("dark-mode") }, { width: 1440, height: 900 })
		dispose = mounted.dispose
		const root = mounted.root
		const plan = await find<HTMLDetailsElement>(root, 'details[aria-label="The agent’s plan"]')
		expect(plan.open).toBe(true)
		expect(plan.querySelector("summary")?.textContent).toContain("1 of 4 done")
		expect(plan.querySelector('[aria-current="step"]')?.textContent).toBe("Add a Theme control to Settings")
		await dispose()
		const other = start(workspaceRoute("webhook-retries"))
		const composer = await find<HTMLTextAreaElement>(other, 'textarea[aria-label="Message the agent"]')
		await userEvent.click(composer)
		await userEvent.type(composer, "Log each retry with its attempt number{Enter}")
		const live = await find<HTMLDetailsElement>(other, 'details[aria-label="The agent’s plan"]')
		// at the test's instant pace the turn may end before a poll sees it run; the seeded turn above shows the step under way
		await until(() => !live.open && live.querySelector("summary")?.textContent?.includes("4 of 4 done") === true, "the finished plan folds to its count")
		await userEvent.click(live.querySelector("summary")!)
		await until(() => live.open, "a click opens it again")
		expect(live.querySelector('[aria-current="step"]')).toBeNull()
	})

	it("shows spend against the budget, by model and by repository", async () => {
		const root = start(StudioRoute.Usage())
		await until(() => root.querySelector('ul[aria-label="Usage by repository"] li') !== null, "the usage loads")
		expect(root.querySelector("meter")).not.toBeNull()
		expect(text(root)).toContain("Resets Jan 1")
		const repos = [...root.querySelectorAll('ul[aria-label="Usage by repository"] li')].map((li) => li.querySelector("[title]")?.textContent)
		expect(repos).toEqual(expect.arrayContaining(["fieldwork/web", "fieldwork/api"]))
		expect(root.querySelector('ul[aria-label="Usage by model"] li')).not.toBeNull()
		// the sample's web repository has a monthly limit, and teammates started some workspaces
		await until(() => text(root).includes("Repository limits"), "the repository limits load")
		expect(root.querySelectorAll("meter").length).toBeGreaterThan(1)
		expect(root.querySelector('ul[aria-label="Usage by person"] li')).not.toBeNull()
	})

	it("points an empty studio at connecting a repository", async () => {
		const mounted = mount(AgentStudio, {}, { width: 1440, height: 900, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(WorkspacesFixture, "no-repos"), Layer.succeed(SampleConnectHref, "/settings/repositories")) })
		dispose = mounted.dispose
		await until(() => text(mounted.root).includes("Connect a repository to start"), "the empty state shows")
		const link = await find<HTMLAnchorElement>(mounted.root, 'a[href="/settings/repositories"]')
		expect(link.textContent).toBe("Connect a repository")
		expect(mounted.root.querySelector('textarea[aria-label="What should the agent work on?"]')).toBeNull()
	})
})

const vi_find = async (root: HTMLElement, label: string) => {
	await until(() => [...root.querySelectorAll("button")].some((b) => b.textContent?.trim() === label), `the ${label} button shows`)
	return [...root.querySelectorAll("button")].find((b) => b.textContent?.trim() === label)!
}

describe("agent studio template: inside an app", () => {
	const mountWith = (props: Record<string, unknown>, layer: Layer.Layer<never>) => {
		const mounted = mount(AgentStudio, props, { width: 1440, height: 900, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), layer) })
		dispose = mounted.dispose
		return mounted.root
	}

	it("takes the app's name and settings link, and leaves the app's own links to the app's Router", async () => {
		const root = mountWith({ brand: "Code", settingsHref: "/settings/repositories", inApp: true }, Layer.empty)
		await until(() => text(root).includes("fieldwork/api"), "the workspaces load")
		expect(spokenName(root.querySelector('aside a[href="/"]')!)).toBe("Code")
		const settings = await find<HTMLAnchorElement>(root, 'aside a[href="/settings/repositories"]')
		expect(settings.textContent).toBe("Settings")
		// the studio doesn't take the click: the app's Router (here, this listener) gets it
		let taken: boolean | null = null
		const after = (event: MouseEvent) => {
			taken = event.defaultPrevented
			event.preventDefault()
		}
		window.addEventListener("click", after)
		await userEvent.click(settings)
		window.removeEventListener("click", after)
		expect(taken).toBe(false)
		expect(text(root)).not.toContain("Page not found")
		// a studio link is still the studio's
		await userEvent.click(await find(root, 'nav a[href="/w/audit-export"]'))
		await until(() => heading(root) === "Export the audit log as CSV", "the workspace opens")
	})

	it("on its own, takes every link and shows its own Page not found", async () => {
		const root = mountWith({ settingsHref: "/settings/repositories" }, Layer.empty)
		await until(() => text(root).includes("fieldwork/api"), "the workspaces load")
		expect(spokenName(root.querySelector('aside a[href="/"]')!)).toBe("Agent studio")
		await userEvent.click(await find(root, 'aside a[href="/settings/repositories"]'))
		await until(() => text(root).includes("Page not found"), "the studio's not-found page shows")
	})

	it("on a runner with no budget, no settings and no rename, hides the meters and the rename control", async () => {
		// repository limits come from settings, so a runner without them shows no meter either
		const plain = Layer.effect(Workspaces, Effect.map(Effect.service(Workspaces), ({ budget: _budget, settings: _settings, renameWorkspace: _rename, ...rest }) => Workspaces.of(rest))).pipe(Layer.provide(Workspaces.sample))
		const root = mountWith({ route: StudioRoute.Usage() }, Layer.succeed(WorkspacesBackend, plain))
		await until(() => root.querySelector('ul[aria-label="Usage by repository"] li') !== null, "the usage loads")
		expect(root.querySelector("meter")).toBeNull()
		expect(text(root)).not.toContain("Budget")
		expect(text(root)).not.toContain("Repository limits")
		await dispose()
		const page = mountWith({ route: workspaceRoute("webhook-retries") }, Layer.succeed(WorkspacesBackend, plain))
		await until(() => heading(page) !== "", "the workspace opens")
		expect(page.querySelector('button[aria-label="Rename workspace"]')).toBeNull()
	})

	it("names repositories on the usage page as the backend names them, not by id", async () => {
		const named = Layer.effect(Workspaces, Effect.map(Effect.service(Workspaces), (ws) => Workspaces.of({ ...ws, repos: Effect.map(ws.repos, (rs) => rs.map((r) => ({ ...r, name: `Acme ${r.id.split("/")[1]}` }))) }))).pipe(Layer.provide(Workspaces.sample))
		const root = mountWith({ route: StudioRoute.Usage() }, Layer.succeed(WorkspacesBackend, named))
		await until(() => text(root).includes("Acme web"), "the repositories load")
		const repos = [...root.querySelectorAll('ul[aria-label="Usage by repository"] li')].map((li) => li.querySelector("[title]")?.textContent)
		expect(repos.sort()).toEqual(["Acme api", "Acme web"])
		expect(text(root)).not.toContain("fieldwork/")
	})

	it("redraws every model list when the provider's models arrive after the page opened", async () => {
		const sample = [...models]
		try {
			const root = mountWith({ route: StudioRoute.Usage() }, Layer.empty)
			await until(() => root.querySelector('ul[aria-label="Usage by model"] li') !== null, "the usage loads")
			const names = () => [...root.querySelectorAll('ul[aria-label="Usage by model"] li')].map((li) => li.querySelector("[title]")?.textContent)
			// only the models something was spent on
			expect(names()).not.toContain("Ember Pro")
			setModels([{ id: "quill-4", name: "Provider Quill" }, { id: "quill-4-deep", name: "Provider Quill Deep" }].map((m) => ({ ...m, price: { input: 3, output: 15 } })))
			await until(() => names().includes("Provider Quill"), "the usage page takes the provider's names with nothing else changing")
			expect(names()).toContain("Provider Quill Deep")
			await dispose()
			const empty = mountWith({}, Layer.succeed(WorkspacesFixture, "empty"))
			await find<HTMLFormElement>(empty, 'form[aria-label="New workspace"]')
			setModels([{ id: "relay/acme/quill-5", name: "Quill 5", price: { input: 3, output: 15 } }])
			await until(() => agentPickerText(empty) === "Quill 5", "the new workspace's agent picker redraws on the provider's model")
		} finally {
			setModels(sample)
		}
	})

	it("shows Nothing spent yet under Models before any agent ran", async () => {
		const root = mountWith({ route: StudioRoute.Usage() }, Layer.succeed(WorkspacesFixture, "empty"))
		await until(() => root.querySelector('[aria-labelledby="usage-models"]') !== null, "the usage page shows")
		expect(root.querySelector('[aria-labelledby="usage-models"]')?.textContent).toContain("Nothing spent yet")
		expect(root.querySelector('ul[aria-label="Usage by model"]')).toBeNull()
	})

	it("holds a Create pressed while the repositories load, then sends it", async () => {
		const slow = Layer.effect(Workspaces, Effect.map(Effect.service(Workspaces), (ws) => Workspaces.of({ ...ws, repos: Effect.delay(ws.repos, "1500 millis") }))).pipe(Layer.provide(Workspaces.sample))
		const root = mountWith({}, Layer.succeed(WorkspacesBackend, slow))
		const task = await find<HTMLTextAreaElement>(root, 'form[aria-label="New workspace"] textarea')
		await userEvent.type(task, "Add a health check for the queue")
		await userEvent.keyboard("{Enter}")
		const create = () => root.querySelector<HTMLButtonElement>('form[aria-label="New workspace"] button[type="submit"]')
		// the repositories aren't in yet: the click is held and says so, not dropped
		expect(create()?.textContent).toBe("Loading repositories…")
		expect(create()?.getAttribute("aria-disabled")).toBe("true")
		await until(() => heading(root) === "Add a health check for the queue", "the workspace starts once the repositories load")
	})

	it("runs on the backend the app provides, with the models it lists", async () => {
		const sample = [...models]
		setModels([{ id: "relay/acme/quill-5", name: "Quill 5", price: { input: 3, output: 15 } }])
		try {
			// the app's runner, provided at the root: here the sample with no repository, which the page doesn't ask for
			const backend = Workspaces.sample.pipe(Layer.provide(Layer.succeed(WorkspacesFixture, "no-repos")))
			const root = mountWith({}, Layer.succeed(WorkspacesBackend, backend))
			await until(() => text(root).includes("Connect a repository to start"), "the app's backend answers")
			await dispose()
			const other = mountWith({}, Layer.empty)
			await find<HTMLFormElement>(other, 'form[aria-label="New workspace"]')
			await until(() => agentPickerText(other) === "Quill 5", "the agent picker starts on the provider's only model")
		} finally {
			setModels(sample)
		}
	})
})
