import * as Native from "@effect/ui-native/Native"
import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it, vi } from "vitest"
import { isImportant } from "../../src/templates/email/components/listing.ts"
import { displayName, inBox, sortTime } from "../../src/templates/email/domain/Mail.ts"
import { EmailNative } from "../../src/templates/email/native/App.ts"
import { MailRoute } from "../../src/templates/email/routes.ts"
import { Mail } from "../../src/templates/email/services/Mail.ts"
import { sampleClock } from "../../src/templates/shared/clock.ts"
import { SampleLatency, SampleOutage } from "../../src/templates/shared/sample.ts"
import { IssueTrackerNative } from "../../src/templates/issue-tracker/native/App.ts"
import { IssueTrackerRoute } from "../../src/templates/issue-tracker/routes.ts"
import { Issues } from "../../src/templates/issue-tracker/services/Issues.ts"
import { scopeIssues, viewOrder } from "../../src/templates/issue-tracker/components/scope.ts"
import { issueFieldsFor, statusOptions } from "../../src/templates/issue-tracker/domain/Issue.ts"
import { defaultStates } from "../../src/templates/issue-tracker/domain/Workspace.ts"
import { MINE } from "../../src/templates/issue-tracker/routes.ts"
import { groupItems } from "../../src/domain/RecordQuery.ts"
import { role, styleOf } from "./native.ts"

// The work templates on a phone, driven as a person would: the screens over the browser's routes,
// queries and sample services, on a native stack.

const fast = Layer.succeed(SampleLatency, 0)

const layers = (routes: Parameters<typeof RouterStack.layer>[0]) => Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer(routes), fast)

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<ReturnType<typeof layers>>>, routes: Parameters<typeof RouterStack.layer>[0]) =>
	effect.pipe(Effect.scoped, Effect.provide(layers(routes)), Effect.runPromise)

const press = { x: 0, y: 0 }

/** The newest conversation in the inbox's Important tab, as the sample service starts. */
const firstImportant = await Effect.gen(function* () {
	const mail = yield* Mail
	const now = new Date(yield* sampleClock).toISOString()
	const rows = (yield* mail.threads).filter((t) => inBox(t, "inbox", now) && isImportant(t))
	const first = [...rows].sort((a, b) => sortTime(b, now).localeCompare(sortTime(a, now)))[0]!
	// a label it doesn't have yet
	const label = (yield* mail.labels).find((l) => !first.labels.includes(l.id))!
	return { ...first, label: label.name }
}).pipe(Effect.provide(Mail.sample.pipe(Layer.provide(fast))), Effect.runPromise)

/** An invitation in the inbox and its sender, a mailing list's conversation, and a scheduled message. */
const invited = await Effect.gen(function* () {
	const mail = yield* Mail
	const now = new Date(yield* sampleClock).toISOString()
	const threads = yield* Effect.forEach(yield* mail.threads, (t) => mail.thread(t.id))
	const withInvite = threads.find((t) => t.inbox && t.messages.some((m) => m.invite !== null))!
	const message = withInvite.messages.find((m) => m.invite !== null)!
	const list = threads.find((t) => t.inbox && t.list !== null && !t.list.unsubscribed)!
	const scheduled = (yield* mail.outbox).find((o) => o.at > now)!
	return { thread: withInvite.id, message: message.id, sender: displayName(message.from), list: list.id, scheduled: scheduled.id }
}).pipe(Effect.provide(Mail.sample.pipe(Layer.provide(fast))), Effect.runPromise)

describe("email on native", () => {
	it("says when the mail, a conversation or settings can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				for (const path of ["/", "/mail/inbox/x", "/settings"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: MailRoute },
		))

	it("opens a conversation, archives it with Undo, and comes back to the list", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				const row = Locator.testId(`mail-row-${firstImportant.id}`)
				yield* play.expect(role("heading", { name: "Inbox" })).toExist()
				yield* play.fire(row, "press", press)
				yield* play.expect(role("heading", { name: firstImportant.subject })).toExist()
				yield* play.fire(role("button", { name: "Archive" }), "press", press)
				yield* play.expect(role("heading", { name: "Inbox" })).toExist()
				yield* play.expect(row).toBeAbsent()
				yield* play.expect(Locator.text("Archived")).toExist()
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* play.expect(row).toExist()
			}),
			{ routes: MailRoute },
		))

	it("snoozes a conversation from a long press on its row, with Undo", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				const row = Locator.testId(`mail-row-${firstImportant.id}`)
				yield* play.fire(row, "longPress", press)
				yield* play.expect(role("heading", { name: firstImportant.subject })).toExist()
				yield* play.fire(role("menuitem", { name: /^Tomorrow · / }), "press", press)
				yield* play.expect(row).toBeAbsent()
				yield* play.expect(Locator.make("snoozed", (root) => Locator.elements(root).filter((n) => Locator.textOf(n).startsWith("Snoozed until Tomorrow")))).toExist()
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* play.expect(row).toExist()
			}),
			{ routes: MailRoute },
		))

	it("selects two conversations from a long press, archives them together, and puts them back with Undo", async () => {
		const [one, two] = await Effect.gen(function* () {
			const mail = yield* Mail
			const now = new Date(yield* sampleClock).toISOString()
			const rows = (yield* mail.threads).filter((t) => inBox(t, "inbox", now) && isImportant(t))
			return [...rows].sort((a, b) => sortTime(b, now).localeCompare(sortTime(a, now)))
		}).pipe(Effect.provide(Mail.sample.pipe(Layer.provide(fast))), Effect.runPromise)
		await run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				yield* play.fire(Locator.testId(`mail-row-${one!.id}`), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Select" }), "press", press)
				yield* play.fire(Locator.testId(`mail-row-${two!.id}`), "press", press)
				yield* play.expect(Locator.text("2 selected")).toExist()
				yield* play.fire(role("button", { name: "Archive" }), "press", press)
				yield* play.expect(Locator.text("2 conversations archived")).toExist()
				yield* play.expect(Locator.testId(`mail-row-${one!.id}`)).toBeAbsent()
				yield* play.expect(Locator.testId(`mail-row-${two!.id}`)).toBeAbsent()
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* play.expect(Locator.testId(`mail-row-${one!.id}`)).toExist()
				yield* play.expect(Locator.testId(`mail-row-${two!.id}`)).toExist()
			}),
			{ routes: MailRoute },
		)
	})

	it("labels an open conversation, then marks it unread and goes back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				const row = Locator.testId(`mail-row-${firstImportant.id}`)
				yield* play.fire(row, "press", press)
				yield* play.fire(role("button", { name: "More" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Labels…" }), "press", press)
				yield* play.fire(role("checkbox", { name: firstImportant.label }), "press", press)
				yield* play.fire(role("button", { name: "Save" }), "press", press)
				yield* play.expect(Locator.text(`Labeled ${firstImportant.label}`)).toExist()

				yield* play.fire(role("button", { name: "More" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Mark as unread" }), "press", press)
				yield* play.expect(role("heading", { name: "Inbox" })).toExist()
				yield* play.expect(role("button", { name: /^Unread\. / })).toExist()
			}),
			{ routes: MailRoute },
		))

	it("forwards the newest message from More", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				yield* play.fire(Locator.testId(`mail-row-${firstImportant.id}`), "press", press)
				yield* play.fire(role("button", { name: "More" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Forward" }), "press", press)
				yield* play.expect(role("heading", { name: "Forward" })).toExist()
			}),
			{ routes: MailRoute },
		))

	it("switches mailbox from the drawer, and Search swaps in its own list", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Sent/u }), "press", press)
				yield* play.expect(role("heading", { name: "Sent" })).toExist()
				yield* play.fire(role("button", { name: "Search" }), "press", press)
				yield* play.fire(Locator.testId("mail-search"), "input", { value: "zzzz-nothing" })
				yield* play.fire(Locator.testId("mail-search"), "submit", {})
				yield* play.expect(Locator.text("Nothing found")).toExist()
				yield* play.fire(role("button", { name: "Back to Sent" }), "press", press)
				yield* play.expect(role("heading", { name: "Sent" })).toExist()
			}),
			{ routes: MailRoute },
		))

	it("turns on the vacation reply from Settings and saves it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: "Settings" }), "press", press)
				yield* play.expect(role("heading", { name: "Vacation reply" })).toExist()
				yield* play.fire(role("switch", { name: "Reply while away" }), "change", { checked: true })
				yield* play.fire(role("button", { name: "Save changes" }), "press", press)
				yield* play.expect(Locator.text("Settings saved")).toExist()
			}),
			{ routes: MailRoute },
		))

	it("writes a filter in a sheet, drops a blank one, and saves", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				yield* (yield* Router.Router).navigate("/settings/filters")
				// a new filter closed with no search goes
				yield* play.fire(Locator.testId("add-filter"), "press", press)
				yield* play.fire(Locator.testId("filter-done"), "press", press)
				yield* play.expect(role("button", { name: /^New filter/u })).toBeAbsent()
				yield* play.fire(Locator.testId("add-filter"), "press", press)
				yield* play.fire(Locator.testId("filter-query"), "input", { value: "from:billing" })
				yield* play.expect(Locator.text("Matches 2 conversations in your mail now.")).toExist()
				yield* play.fire(role("radio", { name: "Star it" }), "press", press)
				yield* play.fire(Locator.testId("filter-done"), "press", press)
				yield* play.expect(role("button", { name: "from:billing, Star it" })).toExist()
				yield* play.fire(role("button", { name: "Save changes" }), "press", press)
				yield* play.expect(Locator.text("Settings saved")).toExist()
			}),
			{ routes: MailRoute },
		))

	it("writes a new message: asks for an address, adds a Cc, picks a signature, then sends it with Undo", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				yield* play.fire(role("button", { name: "Compose" }), "press", press)
				yield* play.fire(Locator.testId("compose-send"), "press", press)
				yield* play.expect(Locator.text("Add someone to send it to.")).toExist()
				yield* play.fire(Locator.testId("compose-to"), "input", { value: "ada@example.com" })
				yield* play.fire(Locator.testId("compose-subject"), "input", { value: "Lunch" })
				yield* play.fire(Locator.testId("compose-body"), "input", { value: "Thursday at noon?" })
				// copies, and the short signature in place of the default one
				yield* play.fire(role("button", { name: "Cc" }), "press", press)
				yield* play.fire(Locator.testId("compose-cc"), "input", { value: "not an address" })
				yield* play.fire(Locator.testId("compose-send"), "press", press)
				yield* play.expect(Locator.text("not an address isn't an email address.")).toExist()
				yield* play.fire(Locator.testId("compose-cc"), "input", { value: "grace@example.com" })
				yield* play.expect(Locator.make("work signature", (root) => Locator.elements(root).filter((n) => String(n.props?.accessibilityLabel ?? "").startsWith("Signature: ") && n.props?.accessibilityLabel !== "Signature: Chioma"))).toExist()
				yield* play.fire(role("button", { name: "Signature" }), "press", press)
				yield* play.fire(role("radio", { name: "Short" }), "press", press)
				yield* play.expect(Locator.make("short signature", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Signature: Chioma"))).toExist()
				yield* play.fire(Locator.testId("compose-send"), "press", press)
				yield* play.expect(Locator.text("Sending…")).toExist()
				yield* play.expect(Locator.testId("compose-to")).toBeAbsent()
				yield* play.expect(role("heading", { name: "Inbox" })).toExist()
			}),
			{ routes: MailRoute },
		))

	it("answers an invitation, then blocks its sender from More, with Undo", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				yield* play.expect(role("heading", { name: "Inbox" })).toExist()
				yield* (yield* Router.Router).navigate(`/mail/inbox/${invited.thread}`)
				const yes = Locator.testId(`going-${invited.message}-yes`)
				yield* play.fire(yes, "press", press)
				yield* play.expect(yes).toExist()
				expect(Locator.all(play.root.container, yes)[0]?.props?.["accessibilityState"]).toMatchObject({ checked: true })
				yield* play.fire(role("button", { name: "More" }), "press", press)
				yield* play.fire(role("menuitem", { name: `Block ${invited.sender}` }), "press", press)
				yield* play.fire(Locator.testId("confirm"), "press", press)
				yield* play.expect(role("heading", { name: "Inbox" })).toExist()
				yield* play.expect(Locator.text(`Blocked ${invited.sender}`)).toExist()
				yield* play.expect(Locator.testId(`mail-row-${invited.thread}`)).toBeAbsent()
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* play.expect(Locator.testId(`mail-row-${invited.thread}`)).toExist()
			}),
			{ routes: MailRoute },
		))

	it("unsubscribes from a mailing list, and makes a label from the labels sheet", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				yield* (yield* Router.Router).navigate(`/mail/inbox/${invited.list}`)
				yield* play.fire(Locator.testId("thread-unsubscribe"), "press", press)
				yield* play.fire(Locator.testId("confirm"), "press", press)
				yield* play.expect(Locator.make("unsubscribed", (root) => Locator.elements(root).filter((n) => Locator.textOf(n).startsWith("Unsubscribed from ")))).toExist()
				yield* play.expect(Locator.testId("thread-unsubscribe")).toBeAbsent()

				yield* play.fire(role("button", { name: "More" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Labels…" }), "press", press)
				yield* play.fire(Locator.testId("new-label"), "input", { value: "Newsletters" })
				yield* play.fire(Locator.testId("create-label"), "press", press)
				const made = role("checkbox", { name: "Newsletters" })
				yield* play.expect(made).toExist()
				expect(Locator.all(play.root.container, made)[0]?.props?.["accessibilityState"]).toMatchObject({ checked: true })
			}),
			{ routes: MailRoute },
		))

	it("cancels a scheduled send, which goes back to Drafts", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				yield* (yield* Router.Router).navigate("/mail/scheduled")
				yield* play.fire(Locator.testId(`cancel-send-${invited.scheduled}`), "press", press)
				yield* play.expect(Locator.text("Send canceled")).toExist()
				yield* play.expect(Locator.testId(`scheduled-${invited.scheduled}`)).toBeAbsent()
				yield* play.expect(Locator.text("Nothing scheduled")).toExist()
			}),
			{ routes: MailRoute },
		))

	it("schedules a new message with Send later, and lists it under Scheduled", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				yield* play.fire(role("button", { name: "Compose" }), "press", press)
				yield* play.fire(Locator.testId("compose-to"), "input", { value: "ada@example.com" })
				yield* play.fire(Locator.testId("compose-subject"), "input", { value: "Monday plan" })
				yield* play.fire(role("button", { name: "Send later" }), "press", press)
				yield* play.fire(role("menuitem", { name: /^Tomorrow · / }), "press", press)
				const told = Locator.make("scheduled", (root) => Locator.elements(root).filter((n) => Locator.textOf(n).startsWith("Scheduled for Tomorrow")))
				yield* play.expect(told).toExist()
				yield* (yield* Router.Router).navigate("/mail/scheduled")
				yield* play.expect(Locator.make("listed", (root) => Locator.elements(root).filter((n) => Locator.textOf(n).startsWith("Monday plan · goes tomorrow")))).toExist()
			}),
			{ routes: MailRoute },
		))

	it("takes a scheduled message back with the toast's Undo", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				yield* play.fire(role("button", { name: "Compose" }), "press", press)
				yield* play.fire(Locator.testId("compose-to"), "input", { value: "ada@example.com" })
				yield* play.fire(Locator.testId("compose-subject"), "input", { value: "Monday plan" })
				yield* play.fire(role("button", { name: "Send later" }), "press", press)
				yield* play.fire(role("menuitem", { name: /^Tomorrow · / }), "press", press)
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* (yield* Router.Router).navigate("/mail/scheduled")
				yield* play.expect(Locator.make("listed", (root) => Locator.elements(root).filter((n) => Locator.textOf(n).startsWith("Monday plan")))).toBeAbsent()
				yield* play.expect(Locator.text("Couldn't undo it")).toBeAbsent()
			}).pipe(Effect.provide(TestClock.layer())),
			{ routes: MailRoute },
		))

	// the shell draws the toasts, so it can't send its own to them: an Undo that fails must still say so
	it("says when a toast's Undo can't take the send back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				yield* play.fire(role("button", { name: "Compose" }), "press", press)
				yield* play.fire(Locator.testId("compose-to"), "input", { value: "ada@example.com" })
				yield* play.fire(Locator.testId("compose-subject"), "input", { value: "Monday plan" })
				yield* play.fire(role("button", { name: "Send later" }), "press", press)
				yield* play.fire(role("menuitem", { name: /^Tomorrow · / }), "press", press)
				// canceled from Scheduled first, so the toast's Undo finds nothing to take back
				yield* (yield* Router.Router).navigate("/mail/scheduled")
				yield* play.fire(Locator.make("cancel", (root) => Locator.elements(root).filter((n) => String(n.props?.testID ?? "").startsWith("cancel-send-") && n.props?.testID !== `cancel-send-${invited.scheduled}`)), "press", press)
				yield* play.expect(Locator.text("Send canceled")).toExist()
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* play.expect(Locator.text("Couldn't undo it")).toExist()
			}).pipe(Effect.provide(TestClock.layer())),
			{ routes: MailRoute },
		))

	it("draws a newsletter's Markdown as text, not markup", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(EmailNative, RouterStack.props(MailRoute))
				yield* (yield* Router.Router).navigate(`/mail/inbox/${invited.list}`)
				yield* play.expect(role("heading", { name: "This week" })).toExist()
				yield* play.expect(Locator.make("raw", (root) => Locator.elements(root).filter((n) => Locator.textOf(n).includes("## ")))).toBeAbsent()
			}),
			{ routes: MailRoute },
		))
})

/** The first issue the first view shows, as the sample service starts: the list draws only what's on screen. */
const firstIssue = await Effect.gen(function* () {
	const issues = yield* Issues
	const all = yield* issues.list
	const fields = issueFieldsFor(yield* issues.workspace, all)
	const view = (yield* issues.views).find((v) => !v.id.startsWith(MINE))!.view
	const shown = viewOrder(scopeIssues(all, { _tag: "All" }, defaultStates), view, fields)
	const status = fields.find((f) => f.key === "status")!
	const [first, second] = groupItems(shown, fields.find((f) => f.key === (view.groupBy ?? "status")) ?? status, {})[0]!.items
	return { ...first!, second: second!.id, status: statusOptions.find((o) => o.value === first!.values["status"])!.label }
}).pipe(Effect.provide(Issues.sample.pipe(Layer.provide(fast))), Effect.runPromise)

/** The newest issue waiting in triage, and the first cycle, as the sample service starts. */
const triaged = await Effect.gen(function* () {
	const issues = yield* Issues
	const queue = (yield* issues.list).filter((i) => i.values["status"] === "triage")
		.sort((a, b) => String(b.values["created"] ?? "").localeCompare(String(a.values["created"] ?? "")))
	const cycle = (yield* issues.workspace).cycles[0]!
	const note = (yield* issues.notifications).find((n) => !n.read && n.snoozedUntil === undefined)!
	return { issue: queue[0]!, cycle, note }
}).pipe(Effect.provide(Issues.sample.pipe(Layer.provide(fast))), Effect.runPromise)

describe("issue tracker on native", () => {
	it("says when the issues, the inbox, triage or plans can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				for (const path of ["/", "/inbox", "/triage", "/cycles", "/projects"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: IssueTrackerRoute },
		))

	it("filters the issue list: each priority counts its issues, and the filter shows until it's saved", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				// with saved views, the filter row waits behind a button
				yield* play.fire(role("button", { name: "Filter and display" }), "press", press)
				yield* play.fire(role("button", { name: "+ Filter" }), "press", press)
				yield* play.fire(role("radio", { name: "Priority" }), "press", press)
				yield* play.fire(role("checkbox", { name: "Urgent, 12" }), "press", press)
				yield* play.expect(Locator.text("12 of 111 issues")).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("renames, deletes and stars a view from a long press in the drawer", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				const drawer = () => play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* drawer()
				yield* play.fire(role("link", { name: "Backlog" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Rename…" }), "press", press)
				yield* play.fire(Locator.testId("view-name"), "input", { value: "Later" })
				yield* play.fire(Locator.testId("view-name-save"), "press", press)
				yield* play.expect(Locator.testId("view-name")).toBeAbsent()
				yield* drawer()
				yield* play.fire(role("link", { name: "Board" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Delete view…" }), "press", press)
				yield* play.fire(role("button", { name: "Delete view" }), "press", press)
				yield* drawer()
				yield* play.expect(role("link", { name: "Board" })).toBeAbsent()
				// a starred view is in the favorites too
				yield* play.fire(role("link", { name: "Later" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Add to favorites" }), "press", press)
				// the favorites come first; the view's own link is the second
				const views = Locator.make("the views' Later link", (root) => Locator.all(root, role("link", { name: "Later" })).slice(1))
				yield* play.fire(views, "longPress", press)
				yield* play.fire(role("menuitem", { name: "Remove from favorites" }), "press", press)
				yield* play.expect(views).toBeAbsent()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("names an issue's team above its title, not the id the bar already shows", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* (yield* Router.Router).navigate("/issues/WEB-43")
				yield* play.expect(Locator.text("Web")).toExist()
				yield* play.expect(Locator.text("Web / WEB-43", { exact: false })).toBeAbsent()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("stars an issue from its bar into Favorites, and takes it off from the Favorites screen", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* (yield* Router.Router).navigate("/issues/WEB-43")
				yield* play.fire(role("button", { name: "Add to favorites" }), "press", press)
				yield* play.expect(role("button", { name: "Remove from favorites" })).toExist()
				yield* (yield* Router.Router).navigate("/favorites")
				const row = Locator.testId("favorite-row-issue:WEB-43")
				yield* play.expect(row).toExist()
				yield* play.fire(role("button", { name: "WEB-43 Inline errors for expired cards options" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Remove from favorites" }), "press", press)
				yield* play.expect(row).toBeAbsent()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("copies an issue's branch name from its screen", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				const copied: Array<string> = []
				vi.stubGlobal("navigator", { clipboard: { writeText: (text: string) => Promise.resolve(void copied.push(text)) } })
				yield* (yield* Router.Router).navigate("/issues/WEB-40")
				yield* play.fire(role("button", { name: "Copy branch name" }), "press", press)
				yield* play.expect(role("button", { name: "Copied" })).toExist()
				expect(copied[0]).toMatch(/^kwame\/web-40-/u)
			}).pipe(Effect.ensuring(Effect.sync(() => vi.unstubAllGlobals()))),
			{ routes: IssueTrackerRoute },
		))

	it("adds sub-issues from an issue's screen, one after another, and lists them under it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* (yield* Router.Router).navigate("/issues/WEB-40")
				yield* play.fire(role("button", { name: "Add sub-issue" }), "press", press)
				yield* play.fire(Locator.testId("inline-create-WEB-40-title"), "input", { value: "Measure the cart total" })
				yield* play.fire(Locator.testId("inline-create-WEB-40-title"), "submit", { value: "Measure the cart total" })
				yield* play.fire(Locator.testId("inline-create-WEB-40-title"), "input", { value: "Write down the slow steps" })
				yield* play.fire(role("button", { name: "Create" }), "press", press)
				yield* play.expect(role("link", { name: /^WEB-\d+ Measure the cart total$/u })).toExist()
				yield* play.expect(role("link", { name: /^WEB-\d+ Write down the slow steps$/u })).toExist()
				yield* play.expect(Locator.testId("inline-create-WEB-40-card")).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("copies an issue, sets a reminder and deletes it from the issue's More actions menu", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* (yield* Router.Router).navigate("/issues/WEB-40")
				yield* play.expect(role("button", { name: "More actions" })).toExist()
				yield* play.fire(role("button", { name: "More actions" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Remind me" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Tomorrow" }), "press", press)
				yield* play.expect(Locator.text("Back in your inbox tomorrow")).toExist()
				yield* play.fire(role("button", { name: "More actions" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Delete issue" }), "press", press)
				yield* play.expect(role("button", { name: "Restore" })).toExist()
				yield* play.fire(role("button", { name: "Restore" }), "press", press)
				yield* play.fire(role("button", { name: "More actions" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Make a copy" }), "press", press)
				yield* play.expect(Locator.text("Made a copy: WEB-", { exact: false })).toExist()
				yield* play.expect(Locator.text("Pay button stays disabled after a retry (copy)")).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("shows the description's history and puts an earlier version back, then makes a project of the issue", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* (yield* Router.Router).navigate("/issues/WEB-47")
				yield* play.fire(role("button", { name: "More actions" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Show description history" }), "press", press)
				yield* play.expect(Locator.text("Description history")).toExist()
				yield* play.expect(Locator.text("Current version")).toExist()
				yield* play.fire(role("button", { name: /^Autosave/ }), "press", press)
				yield* play.fire(role("button", { name: "Restore" }), "press", press)
				yield* play.expect(Locator.text("Restored an earlier description")).toExist()
				yield* play.fire(role("button", { name: "More actions" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Convert to project" }), "press", press)
				yield* play.expect(Locator.text("WEB-47 is now the project", { exact: false })).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("replies to a project's update, and says what changed since the last one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* (yield* Router.Router).navigate("/projects/checkout")
				yield* play.expect(Locator.text("Progress 18% → 31% · 2 more issues done · 3 issues added · Target Jan 15 → Jan 29")).toExist()
				yield* play.expect(Locator.text("I can take the rounding fix this cycle if Leo reviews it.")).toExist()
				yield* play.expect(Locator.testId("comment-box-u-checkout-2")).toExist()
				yield* play.fire(Locator.testId("comment-box-u-checkout-2"), "input", { value: "I'll review it." })
				yield* play.fire(Locator.testId("post-u-checkout-2"), "press", press)
				yield* play.expect(Locator.text("I'll review it.")).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("posts a project update from the phone, and lists the project's resources", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* (yield* Router.Router).navigate("/projects/checkout")
				yield* play.expect(Locator.text("One-page checkout spec")).toExist()
				yield* play.fire(Locator.testId("write-update"), "press", press)
				yield* play.fire(Locator.testId("post-update"), "press", press)
				yield* play.expect(Locator.text("Say how the project is going before you post.")).toExist()
				yield* play.fire(Locator.testId("update-body"), "input", { value: "Rounding is fixed; beta is back on track." })
				yield* play.fire(Locator.testId("post-update"), "press", press)
				yield* play.expect(Locator.text("Rounding is fixed; beta is back on track.")).toExist()
				yield* play.expect(Locator.testId("write-update")).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("changes a project's blockers", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* (yield* Router.Router).navigate("/projects/onboarding")
				yield* play.expect(Locator.testId("blocker-checkout")).toExist()
				yield* play.fire(role("button", { name: "Change" }), "press", press)
				yield* play.fire(role("checkbox", { name: "Checkout redesign" }), "press", press)
				yield* play.expect(Locator.testId("blocker-checkout")).toHaveCount(0)
			}),
			{ routes: IssueTrackerRoute },
		))

	it("lists issues that read alike on an issue, and marks one as its duplicate", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* (yield* Router.Router).navigate("/issues/PLT-63")
				yield* play.expect(role("link", { name: /^PLT-44 Retry webhooks with exponential backoff, \d+% alike$/u })).toExist()
				yield* play.fire(role("button", { name: "Mark as duplicate" }), "press", press)
				yield* play.expect(Locator.text("Closed as a duplicate of PLT-44.")).toExist()
				yield* play.expect(Locator.testId("similar-PLT-63")).toBeAbsent()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("shows likely duplicates while a new issue's title is typed", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(Locator.testId("new-issue"), "press", press)
				yield* play.fire(Locator.testId("new-issue-title"), "input", { value: "Crash when I open a deleted rec" })
				yield* play.expect(role("link", { name: /^MOB-\d+ Crash when opening a deleted record/u })).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("lets the views scroll to the screen's edge, the first lined up with the title", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				const views = play.root.get(role("toolbar", { name: "Issues views" }))
				// the row itself has no margin; its content keeps the title's 16 points
				expect(views.props?.contentContainerStyle).toMatchObject({ paddingHorizontal: 16 })
			}),
			{ routes: IssueTrackerRoute },
		))

	it("shows a board view as columns, and moves a card to another column", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/views/board")
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				const card = Locator.testId("card-PLT-44")
				yield* play.expect(card.pipe(Locator.inside(Locator.testId("column-todo")))).toExist()
				yield* play.fire(card, "accessibilityAction", { actionName: "move" })
				yield* play.fire(role("radio", { name: "In Progress" }), "press", press)
				yield* play.expect(card.pipe(Locator.inside(Locator.testId("column-started")))).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("makes a copy of a card from its long-press menu, then a project of it", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/views/board")
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				const card = Locator.testId("card-PLT-44")
				// a long press with no move opens the card's menu when the finger lifts
				const menu = (item: string) => Effect.gen(function* () {
					yield* play.fire(card, "longPress", press)
					yield* play.fire(card, "pressOut", press)
					yield* play.fire(role("menuitem", { name: item }), "press", press)
				})
				yield* menu("Make a copy")
				yield* play.expect(Locator.text("Made a copy: PLT-", { exact: false })).toExist()
				// the copy opened over the board
				yield* play.fire(role("button", { name: /^Back(?!log)/u }), "press", press)
				yield* menu("Convert to project")
				yield* play.expect(Locator.text("PLT-44 is now the project", { exact: false })).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("hides a board column from its menu and shows it again from the rail", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/views/board")
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(role("button", { name: "In Review options" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Hide column" }), "press", press)
				yield* play.expect(Locator.testId("column-review")).toBeAbsent()
				yield* play.fire(role("button", { name: /^Show In Review/u }), "press", press)
				yield* play.expect(Locator.testId("column-review")).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("searches issues from the bar, opens a hit, and goes back to the search", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(Locator.testId("search-issues"), "press", press)
				yield* play.fire(Locator.tag("input").pipe(Locator.inside(Locator.testId("search"))), "input", { value: "retry team:plt" })
				yield* Effect.sleep("400 millis")
				yield* play.expect(Locator.testId("result-PLT-44")).toExist()
				yield* play.expect(Locator.testId("result-MOB-42")).toBeAbsent()
				yield* play.fire(Locator.testId("result-PLT-44"), "press", press)
				yield* play.expect(role("heading", { name: "PLT-44" })).toExist()
				yield* play.fire(role("button", { name: /^Back(?!log)/u }), "press", press)
				yield* play.expect(Locator.testId("result-PLT-44")).toExist()
				yield* play.expect(role("heading", { name: "PLT-44" })).toBeAbsent()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("renames an upcoming cycle and changes its capacity, then can't start it while another runs", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/cycles/c25")
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(Locator.testId("edit-cycle"), "press", press)
				yield* play.fire(Locator.testId("cycle-name"), "input", { value: "Holiday freeze" })
				yield* play.fire(Locator.testId("save-cycle"), "press", press)
				yield* play.expect(role("heading", { name: "Holiday freeze" })).toExist()
				yield* play.fire(Locator.testId("start-cycle"), "press", press)
				yield* play.expect(Locator.text("Cycle 24 is still running. End it first.")).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("opens Settings: members and an API key shown once", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate(IssueTrackerRoute.print(IssueTrackerRoute.Settings()))
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.expect(Locator.text("Noor Patel")).toExist()
				yield* play.fire(Locator.testId("settings-tabs-keys"), "press", press)
				yield* play.expect(Locator.text("CI pipeline")).toExist()
				yield* play.fire(Locator.testId("new-key"), "press", press)
				yield* play.fire(Locator.testId("new-key-name"), "input", { value: "Release script" })
				yield* play.fire(Locator.testId("create-key"), "press", press)
				yield* play.expect(Locator.text("Release script is ready")).toExist()
				yield* play.expect(Locator.testId("new-key-value")).toExist()
				yield* play.expect(Locator.testId("settings-tabs-notifications")).toBeAbsent()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("opens your preferences over the app from the account menu: appearance, then notifications", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("button", { name: /account menu$/u }), "press", press)
				yield* play.fire(Locator.text("Preferences"), "press", press)
				yield* play.expect(Locator.text("On this device")).toExist()
				yield* play.fire(role("tab", { name: "Notifications" }), "press", press)
				yield* play.expect(Locator.text("Assigned to me")).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("sets a team's cycles to three weeks, then turns them off", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate(IssueTrackerRoute.print(IssueTrackerRoute.Settings()))
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(Locator.testId("settings-tabs-workflow"), "press", press)
				yield* play.expect(Locator.testId("cycle-settings")).toExist()
				yield* play.fire(role("button", { name: "Length: 2 weeks" }), "press", press)
				yield* play.fire(role("radio", { name: "3 weeks" }), "press", press)
				yield* play.expect(role("button", { name: "Length: 3 weeks" })).toExist()
				yield* play.fire(role("switch", { name: "Run cycles" }), "change", { checked: false })
				yield* play.expect(role("button", { name: /^Length/u })).toBeAbsent()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("renames a label and adds a single-select group", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate(IssueTrackerRoute.print(IssueTrackerRoute.Settings()))
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(Locator.testId("settings-tabs-workflow"), "press", press)
				yield* play.expect(Locator.testId("label-docs")).toExist()
				yield* play.fire(role("button", { name: "Docs options" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Rename" }), "press", press)
				yield* play.fire(Locator.testId("label-name"), "input", { value: "Bug" })
				yield* play.fire(Locator.testId("save-label"), "press", press)
				yield* play.expect(Locator.text("There's already a label called Bug.")).toExist()
				yield* play.fire(Locator.testId("label-name"), "input", { value: "Documentation" })
				yield* play.fire(Locator.testId("save-label"), "press", press)
				yield* play.expect(Locator.text("Documentation")).toExist()
				yield* play.fire(Locator.testId("add-label-group"), "press", press)
				yield* play.fire(Locator.testId("label-name"), "input", { value: "Platform" })
				yield* play.fire(role("switch", { name: "One per issue" }), "change", { checked: true })
				yield* play.fire(Locator.testId("save-label"), "press", press)
				yield* play.expect(Locator.text("Platform", { exact: false })).toExist()
				yield* play.expect(Locator.text("No labels yet.")).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("creates a project, renames it from its screen, and moves it to the trash", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/projects")
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(Locator.testId("new-project"), "press", press)
				yield* play.fire(Locator.testId("save-project"), "press", press)
				yield* play.expect(Locator.text("Give the project a name.")).toExist()
				yield* play.fire(Locator.testId("project-name"), "input", { value: "Checkout Redesign" })
				yield* play.fire(Locator.testId("save-project"), "press", press)
				yield* play.expect(Locator.text("There's already a project called Checkout redesign.")).toExist()
				yield* play.fire(Locator.testId("project-name"), "input", { value: "Search" })
				// a label made in the sheet is on the project as it's saved
				yield* play.fire(Locator.testId("project-new-label"), "press", press)
				yield* play.fire(Locator.testId("project-new-name"), "input", { value: "Growth" })
				yield* play.fire(Locator.testId("project-add-new"), "press", press)
				yield* play.expect(role("checkbox", { name: "Growth", checked: true })).toExist()
				// a milestone planned in the sheet: unnamed is refused, named it's on the project
				yield* play.fire(Locator.testId("project-add-milestone"), "press", press)
				yield* play.fire(Locator.testId("save-project"), "press", press)
				yield* play.expect(Locator.text("Name each milestone, or remove it.")).toExist()
				yield* play.fire(Locator.testId("milestone-0-name"), "input", { value: "Beta" })
				yield* play.fire(Locator.testId("save-project"), "press", press)
				yield* play.expect(role("heading", { name: "Search" })).toExist()
				yield* play.expect(Locator.text("Beta").pipe(Locator.inside(role("list", { name: "Milestones" })))).toExist()
				yield* play.expect(Locator.text("Growth").pipe(Locator.inside(Locator.testId("project-labels")))).toExist()
				yield* play.fire(Locator.testId("edit-project"), "press", press)
				yield* play.fire(Locator.testId("project-name"), "input", { value: "Search everywhere" })
				yield* play.fire(Locator.testId("save-project"), "press", press)
				yield* play.expect(role("heading", { name: "Search everywhere" })).toExist()
				yield* play.fire(Locator.testId("edit-project"), "press", press)
				yield* play.fire(Locator.testId("trash-project"), "press", press)
				yield* play.expect(Locator.text("Moved Search everywhere to the trash")).toExist()
				yield* play.expect(role("heading", { name: "Search everywhere" })).toBeAbsent()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("puts a new project aside with its members and the project it waits on, then finishes it from Drafts", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/projects")
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(Locator.testId("new-project"), "press", press)
				// nothing to keep until it has words
				yield* play.expect(Locator.testId("project-save-draft")).toBeAbsent()
				yield* play.fire(Locator.testId("project-name"), "input", { value: "Offline sync" })
				yield* play.fire(role("checkbox", { name: "Noor Patel" }), "press", press)
				yield* play.fire(role("checkbox", { name: "Checkout redesign" }), "press", press)
				yield* play.fire(Locator.testId("project-save-draft"), "press", press)
				yield* play.expect(Locator.text("Kept in Drafts")).toExist()
				yield* (yield* Router.Router).navigate("/drafts")
				yield* play.expect(Locator.text("Offline sync").pipe(Locator.inside(Locator.testId("project-drafts")))).toExist()
				yield* play.fire(role("button", { name: /^Open Offline sync/ }).pipe(Locator.inside(Locator.testId("project-drafts"))), "press", press)
				yield* play.expect(role("checkbox", { name: "Noor Patel", checked: true })).toExist()
				yield* play.fire(Locator.testId("save-project"), "press", press)
				yield* play.expect(role("heading", { name: "Offline sync" })).toExist()
				yield* play.expect(Locator.testId("blocker-checkout")).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("lays projects on a board by status from Display, and a move changes the status", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/projects")
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				// the screen swaps its body for the new layout, and the sheet goes with it
				const layout = (name: string) => Effect.gen(function* () {
					// with saved views, Display waits behind a button; each layout brings a fresh bar
					yield* play.fire(role("button", { name: "Filter and display" }), "press", press)
					yield* play.fire(role("button", { name: "Display" }), "press", press)
					yield* play.fire(role("radio", { name }).pipe(Locator.inside(role("radiogroup", { name: "Layout" }))), "press", press)
				})
				yield* layout("Board")
				const card = Locator.testId("card-onboarding")
				yield* play.expect(card.pipe(Locator.inside(Locator.testId("column-planned")))).toExist()
				yield* play.expect(Locator.text("No issues yet").pipe(Locator.inside(card))).toExist()
				yield* play.fire(card, "accessibilityAction", { actionName: "move" })
				yield* play.fire(role("radio", { name: "In progress" }), "press", press)
				yield* play.expect(card.pipe(Locator.inside(Locator.testId("column-started")))).toExist()
				// drawn again from the saved projects, it stays where it was put
				yield* layout("List")
				yield* play.expect(Locator.testId("project-onboarding")).toExist()
				yield* layout("Board")
				yield* play.expect(card.pipe(Locator.inside(Locator.testId("column-started")))).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("names a project's priority and splits its issues by assignee or label", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/projects/checkout")
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.expect(Locator.text("High priority", { exact: false })).toExist()
				yield* play.expect(role("heading", { name: "Progress" })).toExist()
				yield* play.expect(role("list", { name: "Assignees" })).toExist()
				yield* play.fire(Locator.testId("breakdown-label"), "press", press)
				yield* play.expect(role("list", { name: "Labels" })).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("leaves finished projects out and shows a property, from Display", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/projects")
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.expect(Locator.testId("project-magic-links")).toExist()
				// the next milestone waits in Display
				yield* play.expect(Locator.text("◇ Sync engine", { exact: false }).pipe(Locator.inside(Locator.testId("project-offline")))).toBeAbsent()
				yield* play.fire(role("button", { name: "Filter and display" }), "press", press)
				yield* play.fire(role("button", { name: "Display" }), "press", press)
				yield* play.fire(role("radio", { name: "None" }).pipe(Locator.inside(role("radiogroup", { name: "Finished" }))), "press", press)
				yield* play.fire(role("switch", { name: "Next milestone" }), "change", { checked: true })
				yield* play.fire(role("button", { name: "Close" }), "press", press)
				yield* play.expect(Locator.testId("project-magic-links")).toBeAbsent()
				yield* play.expect(Locator.text("◇ Sync engine", { exact: false }).pipe(Locator.inside(Locator.testId("project-offline")))).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("gives an issue row a full touch target", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.expect(Locator.testId(`issue-row-${firstIssue.id}`)).toExist()
				const row = play.root.get(Locator.testId(`issue-row-${firstIssue.id}`))
				expect(Number(styleOf(row)["minHeight"])).toBeGreaterThanOrEqual(44)
			}),
			{ routes: IssueTrackerRoute },
		))

	it("picks two issues with a long press and sets their priority at once", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(Locator.testId(`issue-row-${firstIssue.id}`), "longPress", press)
				yield* play.expect(Locator.text("1 selected")).toExist()
				yield* play.fire(Locator.testId(`issue-row-${firstIssue.second}`), "press", press)
				yield* play.expect(Locator.text("2 selected")).toExist()
				yield* play.fire(role("button", { name: "Actions" }).pipe(Locator.inside(Locator.testId("issue-bulk-bar"))), "press", press)
				yield* play.fire(role("menuitem", { name: "Priority" }), "press", press)
				yield* play.fire(role("radio", { name: "Urgent" }), "press", press)
				yield* play.expect(role("radio", { name: "Urgent" })).toBeAbsent()
				// Done ends picking from the app's bar, not the picked issues' toolbar
				yield* play.expect(role("button", { name: "Done" }).pipe(Locator.inside(Locator.testId("issue-bulk-bar")))).toBeAbsent()
				yield* play.fire(role("button", { name: "Done" }), "press", press)
				yield* play.expect(Locator.testId("issue-bulk-bar")).toBeAbsent()
				yield* play.expect(role("button", { name: "Done" })).toBeAbsent()
				// a press opens an issue again, and both took the priority
				yield* play.fire(Locator.testId(`issue-row-${firstIssue.id}`), "press", press)
				yield* play.expect(role("button", { name: "Priority: Urgent" })).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("opens an issue from the list, moves it to In Progress, and goes back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(Locator.testId(`issue-row-${firstIssue.id}`), "press", press)
				yield* play.expect(role("heading", { name: firstIssue.id })).toExist()
				yield* play.expect(role("button", { name: `Status: ${firstIssue.status}` })).toExist()
				yield* play.fire(Locator.testId("detail-status"), "press", press)
				yield* play.fire(role("radio", { name: "In Progress" }), "press", press)
				yield* play.expect(role("button", { name: "Status: In Progress" })).toExist()
				yield* play.fire(role("button", { name: /^Back(?!log)/u }), "press", press)
				// it moved to In Progress, further down the list than the screen draws
				yield* play.expect(role("heading", { name: "Issues" })).toExist()
				yield* play.expect(Locator.testId("detail-status")).toBeAbsent()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("comments on an issue, mentioning a teammate, and reacts", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(Locator.testId(`issue-row-${firstIssue.id}`), "press", press)
				yield* play.expect(role("heading", { name: "Comments" })).toExist()
				// the box is the kit's editor: type into its line, pick the teammate from its chips
				const line = Locator.testId("block-comment-box-:new.0-0")
				yield* play.fire(line, "focus", {})
				yield* play.fire(line, "input", { value: "@Pri" })
				yield* play.fire(role("button", { name: "Priya Das" }), "press", press)
				yield* play.fire(line, "input", { value: "@Priya Das can you check this on Safari?" })
				yield* play.fire(Locator.testId("post-:new"), "press", press)
				yield* play.expect(Locator.text("@Priya Das can you check this on Safari?")).toExist()
				yield* play.expect(Locator.text("Posting…", { exact: false })).toBeAbsent()
				// a reaction shows at once
				yield* play.fire(role("button", { name: "Add a reaction" }), "press", press)
				yield* play.fire(role("button", { name: "React with 👍" }), "press", press)
				yield* play.expect(role("button", { name: /^👍 1/u })).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("lists an issue's pull requests, with what stops a merge", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.expect(role("link", { name: "Keep the pay button live after a failed retry, #482 · Open · 2 of 3 checks passed" })).toExist()
				yield* play.expect(Locator.text("Required checks must pass first.")).toExist()
				yield* play.expect(Locator.testId("merge-pr-482")).toBeAbsent()
			}),
			{ routes: IssueTrackerRoute, url: "/issues/WEB-40" },
		))

	it("copies a link to a comment, and starts a new issue from it", () => {
		const copied: Array<string> = []
		const device = Layer.succeed(Native.Device, { os: "ios", on: () => () => {}, module: (name: string) => (name === "Clipboard" ? { setString: (text: string) => copied.push(text) } : undefined), blur: () => {}, color: (c: unknown) => c } as Native.Device)
		return run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				const more = role("button", { name: "Actions for Leo Martins's comment" })
				yield* play.fire(more, "press", press)
				yield* play.fire(role("menuitem", { name: "Copy link" }), "press", press)
				yield* play.expect(Locator.text("Copied link to the comment")).toExist()
				expect(copied).toEqual(["/issues/WEB-40#comment-c-web40-1"])
				yield* play.fire(more, "press", press)
				yield* play.fire(role("menuitem", { name: "New issue from comment" }), "press", press)
				const title = Locator.make("the new issue's title", (root) => Locator.elements(root).filter((n) => n.props?.["testID"] === "new-issue-title" && n.props?.["value"] === "The disabled state comes from the old submit handler."))
				yield* play.expect(title).toExist()
				yield* play.fire(Locator.testId("new-issue-create"), "press", press)
				yield* play.expect(Locator.text("Created WEB-69")).toExist()
				yield* play.expect(Locator.testId("new-issue-title")).toBeAbsent()
			}).pipe(Effect.provide(device)),
			{ routes: IssueTrackerRoute, url: "/issues/WEB-40" },
		)
	})

	it("summarizes an issue's discussion", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(Locator.testId("summarize-WEB-40"), "press", press)
				yield* play.expect(Locator.text("2 open threads", { exact: false }).pipe(Locator.inside(Locator.testId("summary-WEB-40")))).toExist()
				yield* play.expect(role("button", { name: "Regenerate" })).toExist()
			}),
			{ routes: IssueTrackerRoute, url: "/issues/WEB-40" },
		))

	it("attaches a link to an issue from a sheet", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(Locator.testId(`issue-row-${firstIssue.id}`), "press", press)
				yield* play.fire(role("button", { name: "Add link" }), "press", press)
				yield* play.fire(Locator.testId(`record-links-${firstIssue.id}-url`), "input", { value: "code.example/northwind/web/pull/501" })
				yield* play.fire(Locator.testId(`record-links-${firstIssue.id}-title`), "input", { value: "The fix" })
				yield* play.fire(role("button", { name: "Attach" }), "press", press)
				yield* play.expect(role("link", { name: "The fix, code.example" })).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("files a new issue from the bar: asks for a title, then offers to open it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(role("button", { name: "New issue" }), "press", press)
				yield* play.fire(Locator.testId("new-issue-create"), "press", press)
				yield* play.expect(Locator.text("Give it a title.")).toExist()
				// a template's Markdown fills the description's editor as blocks, and Blank empties it
				yield* play.fire(role("button", { name: "Bug report" }), "press", press)
				yield* play.expect(Locator.text("What happened")).toExist()
				yield* play.fire(role("button", { name: "Blank" }), "press", press)
				yield* play.expect(Locator.text("What happened")).toHaveCount(0)
				yield* play.fire(Locator.testId("new-issue-title"), "input", { value: "Offline banner on checkout" })
				yield* play.fire(role("switch", { name: "Assign to me" }), "change", { checked: true })
				yield* play.fire(Locator.testId("new-issue-create"), "press", press)
				yield* play.expect(Locator.text("Created WEB-", { exact: false })).toExist()
				// the toast sits over the page, clear of the tab bar
				yield* play.expect(Locator.text("Created WEB-", { exact: false }).pipe(Locator.inside(role("main")))).toExist()
				yield* play.fire(role("button", { name: "Open" }), "press", press)
				yield* play.expect(role("button", { name: /Offline banner on checkout/u })).toExist()
				yield* play.expect(role("button", { name: "Assignee: Kwame Asare" })).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("compares an issue in triage with the one the search picks before marking it a duplicate", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* (yield* Router.Router).navigate("/triage")
				yield* play.fire(Locator.testId("triage-duplicate").pipe(Locator.inside(Locator.testId(`triage-actions-${triaged.issue.id}`))), "press", press)
				yield* play.fire(Locator.testId("triage-merge-search"), "input", { value: "PLT-44" })
				yield* play.fire(role("button", { name: /^PLT-44 /u }), "press", press)
				// nothing is merged yet: the two sit side by side
				yield* play.expect(Locator.text("Duplicate of")).toExist()
				yield* play.expect(Locator.testId(`triage-${triaged.issue.id}`)).toExist()
				yield* play.fire(Locator.testId("triage-confirm-duplicate"), "press", press)
				yield* play.expect(Locator.text(`Merged ${triaged.issue.id} into PLT-44`)).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("declines an issue from its long-press menu in triage, and asks what another duplicates", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/triage")
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				const id = triaged.issue.id
				yield* play.fire(role("button", { name: `${id} ${triaged.issue.title}` }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Decline" }), "press", press)
				yield* play.expect(Locator.text(`Declined ${id}`)).toExist()
				yield* play.expect(Locator.testId(`triage-${id}`)).toBeAbsent()
				yield* play.expect(role("menuitem", { name: "Decline" })).toBeAbsent()
				yield* play.fire(role("button", { name: "PLT-63 Webhook retries flood our endpoint" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Mark as duplicate" }), "press", press)
				yield* play.expect(Locator.testId("triage-merge-search")).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("accepts an issue in triage, then opens a cycle", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Triage/u }), "press", press)
				yield* play.expect(Locator.testId(`triage-${triaged.issue.id}`)).toExist()
				yield* play.fire(Locator.testId("triage-accept").pipe(Locator.inside(Locator.testId(`triage-actions-${triaged.issue.id}`))), "press", press)
				yield* play.fire(Locator.testId("triage-confirm"), "press", press)
				yield* play.expect(Locator.text(`Accepted ${triaged.issue.id}`)).toExist()
				yield* play.expect(Locator.testId(`triage-${triaged.issue.id}`)).toBeAbsent()
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: "Cycles" }), "press", press)
				yield* play.fire(Locator.testId(`cycle-${triaged.cycle.id}`), "press", press)
				yield* play.expect(role("heading", { name: `Cycle ${triaged.cycle.number}` })).toExist()
				yield* play.expect(Locator.testId("cycle-panel")).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("hides a drawer link from the account menu's Customize sidebar", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.expect(role("link", { name: "Projects" })).toExist()
				yield* play.fire(role("button", { name: /account menu$/u }), "press", press)
				yield* play.fire(Locator.text("Customize sidebar"), "press", press)
				yield* play.fire(Locator.testId("show-projects-never"), "press", press)
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.expect(role("link", { name: "Projects" })).toBeAbsent()
				yield* play.expect(role("link", { name: "Cycles" })).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("moves a Plan link up the drawer, as Favorites move", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				const plan = () => Locator.elements(play.root.container).flatMap((n) => {
					const id = String(n.props?.["testID"] ?? "")
					return id.startsWith("frame-link-") && ["triage", "cycles", "projects", "views", "archive", "settings"].includes(id.slice(11)) ? [id.slice(11)] : []
				})
				// Archive and Settings wait in Customize sidebar until the person shows them
				expect(plan()).toEqual(["triage", "cycles", "projects", "views"])
				yield* play.fire(Locator.testId("frame-link-views"), "accessibilityAction", { actionName: "moveUp" })
				yield* play.expect(Locator.testId("frame-link-views")).toExist()
				expect(plan()).toEqual(["triage", "cycles", "views", "projects"])
			}),
			{ routes: IssueTrackerRoute },
		))

	it("snoozes an issue out of triage until the next cycle, and brings it back", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/triage")
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				const id = triaged.issue.id
				yield* play.fire(Locator.testId("triage-snooze").pipe(Locator.inside(Locator.testId(`triage-actions-${id}`))), "press", press)
				yield* play.fire(role("button", { name: /^Next cycle/u }), "press", press)
				yield* play.expect(Locator.text(`Snoozed ${id}`)).toExist()
				yield* play.expect(Locator.testId(`triage-${id}`)).toBeAbsent()
				yield* play.fire(Locator.testId("triage-snoozed"), "press", press)
				yield* play.fire(Locator.testId("triage-snooze").pipe(Locator.inside(Locator.testId(`triage-actions-${id}`))), "press", press)
				yield* play.fire(Locator.testId("triage-unsnooze"), "press", press)
				yield* play.expect(Locator.text(`${id} is back in triage`)).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("merges an issue in triage into the duplicate it suggests", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Triage/u }), "press", press)
				yield* play.expect(Locator.text("Looks like a duplicate of PLT-44")).toExist()
				yield* play.fire(role("button", { name: "Merge into PLT-44" }), "press", press)
				yield* play.expect(Locator.testId("triage-PLT-63")).toBeAbsent()
			}),
			{ routes: IssueTrackerRoute },
		))

	it("opens an issue from the Inbox tab", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(IssueTrackerNative, RouterStack.props(IssueTrackerRoute))
				yield* play.fire(role("button", { name: /^Inbox/u }), "press", press)
				yield* play.expect(role("heading", { name: "Inbox" })).toExist()
				yield* play.fire(Locator.testId(`inbox-row-${triaged.note.id}`), "press", press)
				yield* play.expect(role("heading", { name: triaged.note.issue })).toExist()
			}),
			{ routes: IssueTrackerRoute },
		))
})
