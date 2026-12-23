import * as Native from "@effect/ui-native/Native"
import { TestDevice } from "@effect/ui-native/testing"
import { UiSchema } from "effect/ui"
import { Locator, Play, Scene } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { ActivityInboxEvents, type ActivityItem } from "../../src/ActivityInbox.core.ts"
import type { DescriptionListOptions as WebDescriptionListOptions } from "../../src/DescriptionList.ts"
import { ActivityInbox } from "../../src/native/ActivityInbox.ts"
import { Detail } from "../../src/native/Detail.ts"
import { RecordList, RecordListNativeEvents } from "../../src/native/RecordList.ts"
import { Search } from "../../src/native/Search.ts"
import { Timeline } from "../../src/native/Timeline.ts"
import { ViewToolbar } from "../../src/native/ViewToolbar.ts"
import { ViewToolbarEvents } from "../../src/ViewToolbar.core.ts"
import { SearchEvents } from "../../src/Search.core.ts"
import { TimelineEvents } from "../../src/Timeline.core.ts"
import { RecordListEvents } from "../../src/RecordList.core.ts"
import { DetailEvents } from "../../src/Detail.core.ts"
import type { Item, Property } from "../../src/domain/Record.ts"
import { SearchList } from "../../src/native/SearchList.ts"
import { TreeView } from "../../src/native/TreeView.ts"
import { SearchListEvents } from "../../src/SearchList.core.ts"
import { type TreeNode, TreeViewEvents } from "../../src/TreeView.core.ts"
import { DescriptionList, type DescriptionListOptions } from "../../src/native/DescriptionList.ts"
import { SettingList } from "../../src/native/SettingList.ts"
import { SwipeList } from "../../src/native/SwipeList.ts"
import { avatarBox } from "../../src/native/Avatar.ts"
import { GroupedList, GroupedRow, GroupedSection } from "../../src/native/GroupedList.ts"
import { SettingsBody, SettingsSaveBar, type SettingsSaveBarOptions, SettingsSection } from "../../src/native/Settings.ts"
import { themeFor, themeSource } from "../../src/native/Theme.ts"
import { type SettingItem, SettingListEvents } from "../../src/SettingList.core.ts"
import type { SettingsSaveBar as WebSettingsSaveBar } from "../../src/Settings.ts"
import { type SwipeItem, SwipeListEvents } from "../../src/SwipeList.core.ts"
import { role, run, styleOf, type Accepts, parity } from "./native.ts"

// Lists and records on a phone: what each says to a screen reader, and that a press asks the app
// for the same change the browser's would. The browser's own tests cover the same pieces there.

// ---- Parity with the browser's options -----------------------------------------------------------


// `style` is StyleX's; an item's value is a native child, not a DOM one
parity<Accepts<Omit<DescriptionListOptions<never>, "items">, Omit<WebDescriptionListOptions<never>, "style" | "items">>>(true)
parity<Accepts<SettingsSaveBarOptions<never>, Parameters<typeof WebSettingsSaveBar<never>>[1]>>(true)

// ---- A screen that draws one piece -----------------------------------------------------------------

const Message = UiSchema.TaggedEnum({ Copied: { text: Schema.String }, Saved: {}, Discarded: {} })
type Message = typeof Message.Type

const draws = {
	facts: (h: Native.H<Message>) =>
		DescriptionList(h, {
			label: "Order",
			testID: "facts",
			onCopy: (text) => Message.Copied({ text }),
			items: [
				{ term: "Order", value: "#10482", copy: "10482" },
				{ term: "Total", value: "$1,284.00", hint: "Paid by card" },
			],
		}),
	page: (h: Native.H<Message>) =>
		SettingsBody(h, {
			title: "Notifications",
			lead: "Choose what reaches you.",
			children: SettingsSection(h, { title: "Email", description: "Sent to ada@example.com", aside: h.text.prop("testID", "aside").children("New"), children: h.text.children("Rows") }),
		}),
	grouped: (h: Native.H<Message>) =>
		GroupedList(h, {
			label: "You",
			children: [
				GroupedSection(h, {
					key: "account",
					title: "Account",
					note: "Only you see this.",
					rows: [
						GroupedRow(h, { key: "status", label: "Status", value: "In a meeting" }),
						false,
						GroupedRow(h, { key: "notifications", label: "Notifications", value: "On", onPress: Message.Saved() }),
						GroupedRow(h, { key: "out", label: "Sign out", tone: "danger", role: "button", onPress: Message.Discarded() }),
					],
				}),
			],
		}),
	people: (h: Native.H<Message>) =>
		GroupedList(h, {
			label: "Members",
			children: GroupedSection(h, {
				key: "members",
				avatars: true,
				rows: [
					GroupedRow(h, { key: "ada", label: "Ada Lovelace", detail: "Design", avatar: { id: "ada", name: "Ada Lovelace", presence: "away" }, onPress: Message.Saved() }),
					GroupedRow(h, { key: "ben", label: "Ben Okafor", avatar: { id: "ben", name: "Ben Okafor" } }),
				],
			}),
		}),
	choices: (h: Native.H<Message>) =>
		GroupedSection(h, {
			key: "priority",
			icons: true,
			rows: [
				GroupedRow(h, { key: "urgent", label: "Urgent", lead: h.view.prop("testID", "dot"), checked: true, onPress: Message.Saved() }),
				GroupedRow(h, { key: "low", label: "Low", checked: false, onPress: Message.Discarded() }),
			],
		}),
	dirty: (h: Native.H<Message>) => SettingsSaveBar(h, { state: "dirty", changes: 3, onSave: Message.Saved(), onDiscard: Message.Discarded() }),
	failed: (h: Native.H<Message>) => SettingsSaveBar(h, { state: "failed", error: "The name is taken.", onSave: Message.Saved(), onDiscard: Message.Discarded() }),
	clean: (h: Native.H<Message>) => SettingsSaveBar(h, { state: "clean", onSave: Message.Saved(), onDiscard: Message.Discarded() }),
} as const

type Draw = keyof typeof draws

const Harness = Native.component({
	name: "Harness",
	props: Schema.Struct({ draw: Schema.String }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ heard: [] }),
	update: {
		Copied: ($, { text }) => $.evolve({ heard: (h) => [...h, `copied ${text}`] }),
		Saved: ($) => $.evolve({ heard: (h) => [...h, "saved"] }),
		Discarded: ($) => $.evolve({ heard: (h) => [...h, "discarded"] }),
	},
	view: (h, model) => h.view.children(h.text.prop("testID", "heard").children(model.heard.join(", ")), draws[h.props.draw as Draw](h)),
})

const start = (draw: Draw) => Scene.start(Harness, { draw })
const press = { x: 0, y: 0 }
const heard = (s: { get: (l: Locator.Locator) => Locator.Node }) => Locator.textOf(s.get(Locator.testId("heard")))
const light = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} })


describe("native lists and records", () => {
	it("DescriptionList: each fact reads term then value; a copy value is selectable and has a Copy button", () => {
		const s = start("facts")
		expect(styleOf(s.get(Locator.testId("facts"))).accessibilityLabel).toBe("Order")
		s.expect(role("listitem", { name: "Total: $1,284.00, Paid by card" })).toExist()
		expect(styleOf(s.get(Locator.text("#10482"))).selectable).toBe(true)
		s.fire(role("button", { name: "Copy order" }), "press", press)
		expect(heard(s)).toBe("copied 10482")
		expect(styleOf(s.get(role("listitem", { name: "Total: $1,284.00, Paid by card" }))).borderColor).toBe(light.color.line)
	})

	it("Settings: a titled screen of sections, each heading named", () => {
		const s = start("page")
		s.expect(role("heading", { name: "Notifications" })).toExist()
		s.expect(role("heading", { name: "Email" })).toExist()
		s.expect(Locator.text("Sent to ada@example.com")).toExist()
		// an aside centers on the heading's words, its touch target reaching past them
		const heads = Locator.make("section heads", (root) => Locator.elements(root).filter((n) => styleOf(n).flexDirection === "row" && styleOf(n).paddingHorizontal === light.space.xl))
		expect(styleOf(s.get(heads)).alignItems).toBe("center")
		const asides = Locator.make("asides", (root) => Locator.elements(root).filter((n) => styleOf(n).marginVertical === -light.space.sm))
		expect(Locator.textOf(s.get(asides))).toBe("New")
	})

	it("GroupedList: a group's rows read as one, a hairline between each two; a link opens, an action acts", () => {
		const s = start("grouped")
		s.expect(role("heading", { name: "Account" })).toExist()
		s.expect(Locator.text("Only you see this.")).toExist()
		s.fire(role("link", { name: "Notifications, On" }), "press", press)
		s.fire(role("button", { name: "Sign out" }), "press", press)
		expect(heard(s)).toBe("saved, discarded")
		// three rows, the false left out: two hairlines, drawn and not read
		const rules = Locator.make("hairlines", (root) => Locator.elements(root).filter((n) => n.props?.importantForAccessibility === "no-hide-descendants" && styleOf(n).height === light.stroke.hairline))
		expect(s.all(rules)).toHaveLength(2)
	})

	it("GroupedList: a person's row leads with their avatar, says whether they're here, and its hairline starts at the text", () => {
		const s = start("people")
		s.fire(role("link", { name: "Ada Lovelace, away, Design" }), "press", press)
		expect(heard(s)).toBe("saved")
		// the row names them, so the avatar itself is silent
		s.expect(role("img", { name: "Ada Lovelace, away" })).toBeAbsent()
		const rule = Locator.make("hairline", (root) => Locator.elements(root).filter((n) => n.props?.importantForAccessibility === "no-hide-descendants" && styleOf(n).height === light.stroke.hairline))
		expect(styleOf(s.get(rule)).marginStart).toBe(light.space.xl + avatarBox("md") + light.space.lg)
	})

	it("GroupedRow: at the largest text sizes a value goes under its label, so neither breaks mid-word", () => {
		const valueBeside = (textScale: number) => {
			const s = start("grouped")
			s.shared(themeSource.provider, { name: "default", scheme: "light", reduceMotion: false, fonts: {}, textScale })
			const row = s.get(role("link", { name: "Notifications, On" }))
			const value = Locator.elements(row).find((n) => n.tag === "text" && Locator.textOf(n) === "On")
			expect(value).toBeDefined()
			return value !== undefined && (row.children ?? []).includes(value)
		}
		expect(valueBeside(1)).toBe(true)
		expect(valueBeside(1.65)).toBe(false)
	})

	it("GroupedRow: a choice is a radio, checked when picked, its glyph where an icon would sit", () => {
		const s = start("choices")
		expect(styleOf(s.get(role("radio", { name: "Urgent" }))).accessibilityState).toMatchObject({ checked: true })
		expect(styleOf(s.get(role("radio", { name: "Low" }))).accessibilityState).toMatchObject({ checked: false })
		s.fire(role("radio", { name: "Low" }), "press", press)
		expect(heard(s)).toBe("discarded")
		s.expect(Locator.testId("dot")).toExist()
		const rule = Locator.make("hairline", (root) => Locator.elements(root).filter((n) => n.props?.importantForAccessibility === "no-hide-descendants" && styleOf(n).height === light.stroke.hairline))
		expect(styleOf(s.get(rule)).marginStart).toBe(light.space.xl + 28 + light.space.lg)
	})

	it("SettingsSaveBar: says how many changed and offers Discard and Save; a refusal is an alert; clean shows nothing", () => {
		const s = start("dirty")
		s.expect(Locator.text("3 unsaved changes")).toExist()
		s.fire(role("button", { name: "Discard" }), "press", press)
		s.fire(role("button", { name: "Save changes" }), "press", press)
		expect(heard(s)).toBe("discarded, saved")
		const failed = start("failed")
		failed.expect(role("alert")).toExist().expect(role("button", { name: "Try again" })).toExist()
		start("clean").expect(role("region")).toBeAbsent()
	})

	const items: ReadonlyArray<SettingItem> = [
		{ id: "digest", label: "Weekly digest", description: "Every Monday", whenOff: "You'll miss the summary.", on: false },
		{ id: "lang", label: "Language", options: [{ value: "en", label: "English" }, { value: "de", label: "German" }], value: "en" },
		{ id: "sso", label: "Single sign-on", on: true, readOnly: "Only the Owner can change this." },
	]

	it("SettingList: a switch asks to turn on; a choice opens its options in a sheet and a pick asks and closes it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SettingList, { label: "Email", items })
				const digest = role("switch", { name: "Weekly digest" })
				yield* play.expect(digest).toExist()
				yield* play.fire(digest, "change", { checked: true })
				yield* play.fire(role("button", { name: "Language: English" }), "press", press)
				yield* play.expect(Locator.tag("modal")).toExist()
				yield* play.expect(role("radio", { name: "English" })).toExist()
				yield* play.fire(role("radio", { name: "German" }), "press", press)
				yield* play.expect(Locator.tag("modal")).toBeAbsent()
				// a read-only row can't change
				const sso = yield* Effect.exit(play.fire(role("switch", { name: "Single sign-on" }), "change", { checked: false }))
				expect(sso._tag).toBe("Failure")
				expect(play.root.emitted).toEqual([
					SettingListEvents.RequestedSwitch({ id: "digest", on: true }),
					SettingListEvents.RequestedChoice({ id: "lang", value: "de" }),
				])
			}),
		))

	it("SettingList: a row that opens its own page shows its summary and status, and a press asks to open it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SettingList, {
					label: "Notifications",
					items: [{ id: "chat", label: "Team chat", opens: true, summary: "#eng-alerts", status: "attention" as const }],
				})
				yield* play.expect(Locator.testId("setting-chat-attention")).toExist()
				yield* play.fire(role("button", { name: "Team chat: #eng-alerts" }), "press", press)
				expect(play.root.emitted).toEqual([SettingListEvents.RequestedOpen({ id: "chat" })])
			}),
		))

	it("SettingList: Back closes the options without asking", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SettingList, { label: "Email", items })
				yield* play.fire(role("button", { name: "Language: English" }), "press", press)
				yield* play.fire(Locator.tag("modal"), "requestClose", {})
				yield* play.expect(Locator.tag("modal")).toBeAbsent()
				expect(play.root.emitted).toEqual([])
			}),
		))

	const mail: ReadonlyArray<SwipeItem> = [
		{ id: "m1", title: "Invoice 1042", description: "Due Friday", meta: "9:41", unread: true },
		{ id: "m2", title: "Standup notes", meta: "2d", href: "/mail/m2", glyph: { _tag: "Person", id: "ada", name: "Ada Lovelace", agent: false } },
	]
	const archive = { id: "archive", label: "Archive", tone: "danger", removes: true } as const
	const read = { id: "read", label: "Mark read", tone: "info" } as const
	const gesture = (dx: number, vx = 0) => ({ x0: 0, y0: 0, moveX: dx, moveY: 0, dx, dy: 0, vx, vy: 0, numberActiveTouches: 1 })

	it("SwipeList: a row follows the finger over its action; far enough, it slides away and the app hears Acted", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SwipeList, { label: "Inbox", items: mail, left: archive, right: read })
				const row = Locator.testId("swipe-m1")
				yield* play.fire(row, "panStart", gesture(0))
				yield* play.fire(row, "pan", gesture(-40))
				yield* play.expect(Locator.text("Archive")).toExist()
				yield* play.fire(row, "panEnd", gesture(-40))
				yield* play.expect(Locator.text("Archive")).toBeAbsent()
				yield* play.fire(row, "panStart", gesture(0))
				yield* play.fire(row, "pan", gesture(120))
				yield* play.expect(Locator.text("Mark read")).toExist()
				yield* play.fire(row, "panEnd", gesture(120))
				yield* Effect.sleep(300)
				expect(play.root.emitted).toEqual([SwipeListEvents.Acted({ id: "m1", action: "read" })])
			}),
		))

	it("SwipeList: a screen reader reads the row and runs its actions by name", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SwipeList, { label: "Inbox", items: mail, left: archive, right: read })
				yield* play.expect(Locator.testId("swipe-m1")).toExist()
				const row = role("list", { name: "Inbox" })
				yield* play.expect(row).toExist()
				yield* play.fire(Locator.testId("swipe-m2"), "accessibilityAction", { actionName: "left" })
				yield* Effect.sleep(300)
				expect(play.root.emitted).toEqual([SwipeListEvents.Acted({ id: "m2", action: "archive" })])
			}),
		))

	it("SwipeList: names each row for a screen reader, unread first", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SwipeList, { label: "Inbox", items: mail, left: archive })
				yield* play.expect(role("list", { name: "Inbox" })).toExist()
				yield* play.expect(Locator.testId("swipe-m1")).toExist()
				const named = Locator.make("labelled", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Unread: Invoice 1042, Due Friday, 9:41" && Array.isArray(n.props?.accessibilityActions) && (n.props.accessibilityActions as ReadonlyArray<{ name: string }>).length === 1))
				yield* play.expect(named).toExist()
				// a row with `href` is a link
				yield* play.expect(role("link", { name: "Standup notes, 2d" })).toExist()
			}),
		))

	const ada = { id: "ada", name: "Ada Lovelace", kind: "person" } as const
	const activity: ReadonlyArray<ActivityItem> = [
		{ id: "a1", kind: "mention", actor: ada, context: "#design", snippet: "Can you check the spacing?", at: "2026-12-07T09:55:00Z", unread: true, href: "/c/design/1" },
		{ id: "a2", kind: "reaction", actor: ada, context: "#design", snippet: "Shipped it", emoji: "🎉", others: 2, at: "2026-12-07T08:00:00Z", unread: false, href: "/c/design/2" },
	]
	const now = "2026-12-07T10:00:00Z"

	it("ActivityInbox: filters say their unread count; a row says who, where and what; Mark read and Mark all read ask", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ActivityInbox, { items: activity, filter: "all", now })
				yield* play.expect(role("button", { name: "All, 1 unread" })).toExist()
				yield* play.expect(role("link", { name: "Ada Lovelace mentioned you in #design. Can you check the spacing?. 5m ago, 5 minutes ago. Unread" })).toExist()
				yield* play.expect(Locator.text("Ada Lovelace and 2 others reacted 🎉 to your message in #design")).toExist()
				yield* play.fire(role("button", { name: "Mark read: Ada Lovelace mentioned you in #design" }), "press", press)
				yield* play.fire(role("button", { name: "Mentions, 1 unread" }), "press", press)
				yield* play.fire(role("button", { name: "Mark all read" }), "press", press)
				expect(play.root.emitted).toEqual([
					ActivityInboxEvents.RequestedMarkRead({ id: "a1" }),
					ActivityInboxEvents.RequestedFilter({ filter: "mentions" }),
					ActivityInboxEvents.RequestedMarkAllRead({ ids: ["a1"] }),
				])
			}),
		))

	it("ActivityInbox: its rows start at the screen's gutter; a face's initials keep their size at large text", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ActivityInbox, { items: activity, filter: "all", now })
				yield* play.expect(role("button", { name: "All, 1 unread" })).toExist()
				const row = Locator.elements(play.root.container).find((n) => styleOf(n).borderBottomWidth === light.stroke.hairline && styleOf(n).paddingVertical === light.space.md)!
				expect(styleOf(row).paddingHorizontal).toBe(light.space.xl)
				const initials = Locator.elements(play.root.container).find((n) => n.tag === "text" && Locator.textOf(n) === "AL")!
				expect(initials.props?.["allowFontScaling"]).toBe(false)
			}),
		))

	it("ActivityInbox: a filter with nothing in it says so", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ActivityInbox, { items: activity, filter: "threads", now })
				yield* play.expect(role("status")).toExist()
				yield* play.expect(Locator.text("No threads yet.")).toExist()
			}),
		))

	const nodes: ReadonlyArray<TreeNode> = [
		{ id: "src", parent: null, label: "src" },
		{ id: "app", parent: "src", label: "App.ts", meta: "2 KB" },
		{ id: "docs", parent: null, label: "docs", hasChildren: true },
		{ id: "readme", parent: null, label: "README.md", disabled: true },
	]

	it("TreeView: a tap selects a row and opens or closes a folder; an open folder still loading says so", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TreeView, { label: "Files", nodes, expanded: ["docs"], selected: "src" })
				yield* play.expect(role("button", { name: "App.ts, 2 KB" })).toBeAbsent()
				yield* play.expect(Locator.text("Loading…")).toExist()
				yield* play.fire(role("button", { name: "src" }), "press", press)
				yield* play.fire(role("button", { name: "docs" }), "press", press)
				const readme = yield* Effect.exit(play.fire(role("button", { name: "README.md" }), "press", press))
				expect(readme._tag).toBe("Failure")
				expect(play.root.emitted).toEqual([
					TreeViewEvents.RequestedSelect({ id: "src" }),
					TreeViewEvents.RequestedExpanded({ expanded: ["docs", "src"] }),
					TreeViewEvents.RequestedSelect({ id: "docs" }),
					TreeViewEvents.RequestedExpanded({ expanded: [] }),
				])
			}),
		))

	it("TreeView: an open folder shows its children; the selected row says so", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TreeView, { label: "Files", nodes, expanded: ["src"], selected: "app" })
				yield* play.expect(role("button", { name: "App.ts, 2 KB" })).toExist()
				const selected = Locator.make("selected", (root) => Locator.elements(root).filter((n) => (n.props?.accessibilityState as { selected?: boolean } | undefined)?.selected === true))
				yield* play.expect(selected).toExist()
				yield* play.expect(Locator.text("App.ts").pipe(Locator.inside(selected))).toExist()
			}),
		))

	const tickets = [
		{ value: "1042", key: "#1042", label: "Refund not received", detail: "Open" },
		{ value: "1043", key: "#1043", label: "Login loop", detail: "Pending" },
		{ value: "1044", key: "#1044", label: "Old ticket", disabled: true },
	]

	it("SearchList: typing filters on key, label and detail and says how many; a tap picks", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SearchList, { label: "Find a ticket", items: tickets })
				const field = Locator.tag("input")
				yield* play.fire(field, "input", { value: "pend" })
				yield* play.expect(role("button", { name: "#1042, Refund not received, Open" })).toBeAbsent()
				yield* play.expect(Locator.text("1 result")).toExist()
				yield* play.fire(role("button", { name: "#1043, Login loop, Pending" }), "press", press)
				yield* play.fire(field, "input", { value: "zzz" })
				yield* play.expect(Locator.text("No results for “zzz”")).toExist()
				expect(play.root.emitted).toEqual([
					SearchListEvents.Searched({ query: "pend" }),
					SearchListEvents.Picked({ value: "1043" }),
					SearchListEvents.Searched({ query: "zzz" }),
				])
			}),
		))

	const fields: ReadonlyArray<Property> = [
		{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "done", label: "Done" }] },
		{ key: "labels", label: "Labels", kind: "multiSelect", options: [{ value: "bug", label: "Bug", tone: "red" }, { value: "ui", label: "UI" }] },
		{ key: "points", label: "Points", kind: "number" },
		{ key: "urgent", label: "Urgent", kind: "checkbox" },
		{ key: "size", label: "Size", kind: "select", options: [{ value: "s", label: "S" }], empty: "No size" },
		{ key: "due", label: "Due date", kind: "date", presets: [{ label: "Tomorrow", words: "tomorrow" }] },
	]
	const task: Item = { id: "t1", title: "Fix the login loop", values: { status: "todo", labels: ["bug"], points: 3, urgent: false } }

	const DetailScreen = Native.component({
		name: "DetailScreen",
		props: Schema.Struct({ titleEditable: Schema.Boolean, create: Schema.optional(Schema.String), compact: Schema.optional(Schema.Boolean) }),
		model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
		message: UiSchema.TaggedEnum({ Heard: { event: DetailEvents } }),
		reads: { theme: themeSource },
	}).make({
		init: () => ({ heard: [] }),
		update: { Heard: ($, { event }) => $.evolve({ heard: (all) => [...all, event._tag === "RequestedEdit" ? `${event.key}=${JSON.stringify(event.value)}` : event._tag === "RequestedOpen" ? `open ${event.item}` : event._tag === "RequestedNewChoice" ? `new ${event.label}` : event.action] }) },
		view: (h, model) =>
			h.view.children(
				h.text.prop("testID", "heard").children(model.heard.join(", ")),
				Detail(h, {
					props: { record: task, fields: h.props.create === undefined ? fields : fields.map((f) => (f.key === "labels" ? { ...f, create: h.props.create! } : f)), titleEditable: h.props.titleEditable, position: { index: 2, count: 40, previous: "t0", next: null }, today: "2026-12-10", ...(h.props.compact === true ? { look: "compact" as const, tools: [{ id: "copy-link", label: "Copy link", icon: "link" as const }] } : {}) },
					onEmit: (event) => ({ _tag: "Heard", event }) as const,
					slots: { body: h.text.children("Users get sent back to sign in.") },
				}),
			),
	})

	it("Detail: a choice opens its options and a pick asks for the edit, showing it at once; a checkbox flips", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DetailScreen, { titleEditable: true })
				yield* play.expect(Locator.text("3 of 40")).toExist()
				yield* play.expect(Locator.text("Users get sent back to sign in.")).toExist()
				yield* play.fire(role("button", { name: "Status: Todo" }), "press", press)
				yield* play.fire(role("radio", { name: "Done" }), "press", press)
				yield* play.expect(Locator.tag("modal")).toBeAbsent()
				yield* play.expect(role("button", { name: "Status: Done" })).toExist()
				yield* play.fire(role("switch", { name: "Urgent" }), "change", { checked: true })
				yield* play.fire(role("button", { name: "Previous record" }), "press", press)
				yield* play.expect(Locator.testId("heard").pipe(Locator.and(Locator.text('status="done", urgent=true, open t0')))).toExist()
			}),
		))

	it("Detail: compact rows show values alone, and a round tool asks for its action", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DetailScreen, { titleEditable: true, compact: true })
				yield* play.expect(role("button", { name: "Status: Todo" })).toExist()
				yield* play.expect(Locator.text("Status", { exact: false })).toBeAbsent()
				yield* play.fire(role("button", { name: "Copy link" }), "press", press)
				yield* play.expect(Locator.testId("heard").pipe(Locator.and(Locator.text("copy-link")))).toExist()
			}),
		))

	it("Detail: a date opens the calendar, and a quick pick sets it and closes it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DetailScreen, { titleEditable: false })
				yield* play.fire(role("button", { name: "Due date: No due date" }), "press", press)
				yield* play.fire(role("button", { name: "Tomorrow" }), "press", press)
				yield* play.expect(Locator.testId("heard").pipe(Locator.and(Locator.text('due="2026-12-11"')))).toExist()
				yield* play.expect(Locator.tag("modal")).toBeAbsent()
				yield* play.expect(role("button", { name: /^Due date: Dec 11/u })).toExist()
			}),
		))

	it("Detail: a field that takes new choices finds one as you type, or adds the typed name", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DetailScreen, { titleEditable: false, create: "New label" })
				yield* play.fire(role("button", { name: /^Labels/ }), "press", press)
				const find = Locator.testId("detail-find")
				yield* play.fire(find, "input", { value: "i" })
				yield* play.expect(role("checkbox", { name: "UI" })).toExist()
				yield* play.expect(role("checkbox", { name: "Bug" })).toBeAbsent()
				yield* play.fire(find, "input", { value: "ui" })
				yield* play.expect(role("button", { name: /^New label/ })).toBeAbsent()
				yield* play.fire(find, "input", { value: "Slow pages " })
				yield* play.fire(role("button", { name: "New label: Slow pages" }), "press", press)
				yield* play.expect(Locator.testId("heard").pipe(Locator.and(Locator.text("new Slow pages")))).toExist()
				// the sheet stays open for more, its field cleared
				yield* play.expect(role("checkbox", { name: "Bug" })).toExist()
			}),
		))

	it("Detail: pads itself to the screen's gutter, in line with a large title", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DetailScreen, { titleEditable: true })
				const body = play.root.get(Locator.text("Users get sent back to sign in."))
				const all = Locator.elements(play.root.container)
				let node = body
				const chain: Array<Locator.Node> = []
				for (let up = all.find((n) => n.children?.includes(node)); up !== undefined; up = all.find((n) => n.children?.includes(node))) {
					chain.push(up)
					node = up
				}
				// the first ancestor with a horizontal padding is the record's own, at the gutter
				expect(styleOf(chain.find((n) => styleOf(n).paddingHorizontal !== undefined)!).paddingHorizontal).toBe(light.space.xl)
			}),
		))

	it("Detail: an unset choice reads as faintly as an unset date", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DetailScreen, { titleEditable: true })
				const ink = (words: string) => play.root.get(Locator.text(words)).props?.color
				expect(ink("No size")).toBeDefined()
				expect(ink("No size")).toBe(ink("No due date"))
			}),
		))

	it("Detail: a choice in the sheet leads with its color, as its value does on the row", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DetailScreen, { titleEditable: false })
				yield* play.fire(role("button", { name: "Labels: Bug" }), "press", press)
				const red = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} }).choice.red
				const dot = Locator.make("red dot", (root) => Locator.elements(root).filter((n) => n.props?.["backgroundColor"] === red && n.props?.["width"] === 8))
				yield* play.expect(dot.pipe(Locator.inside(role("checkbox", { name: "Bug" })))).toExist()
			}),
		))

	it("Detail: a multi-select stays open between picks; a number field takes what's typed; a locked title is a heading", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DetailScreen, { titleEditable: false })
				yield* play.fire(role("button", { name: "Labels: Bug" }), "press", press)
				yield* play.fire(role("checkbox", { name: "UI" }), "press", press)
				yield* play.expect(Locator.tag("modal")).toExist()
				yield* play.fire(role("button", { name: "Done" }), "press", press)
				yield* play.fire(role("button", { name: "Points: 3" }), "press", press)
				yield* play.fire(Locator.tag("input"), "input", { value: "5" })
				yield* play.fire(role("button", { name: "Save" }), "press", press)
				yield* play.expect(Locator.tag("modal")).toBeAbsent()
				yield* play.expect(Locator.testId("heard").pipe(Locator.and(Locator.text('labels=["bug","ui"], points=5')))).toExist()
				yield* play.expect(role("heading", { name: "Fix the login loop" })).toExist()
			}),
		))

	const issues: ReadonlyArray<Item> = [
		{ id: "i1", prefix: "ENG-1", title: "Crash on save", values: { status: "todo", labels: ["bug"] } },
		{ id: "i2", prefix: "ENG-2", title: "Dark mode", values: { status: "done", labels: [] } },
		{ id: "i3", prefix: "ENG-3", title: "Slow search", values: { status: "todo", labels: ["ui"] } },
	]
	const listProps = { label: "Issues", records: issues, fields, view: { groupBy: "status" }, actions: [{ id: "archive", label: "Archive" }], create: "New issue" }

	it("RecordList: a filtered list counts each group in all and offers Clear filters under the rows", () =>
		run(
			Effect.gen(function* () {
				const view = { groupBy: "status", filter: { match: "all" as const, conditions: [{ key: "labels", op: "hasAny" as const, value: ["bug"] }] } }
				const play = yield* Play.make(RecordList, { ...listProps, view, noun: { one: "issue", other: "issues" } })
				yield* play.expect(role("button", { name: "Todo, 1 of 2" })).toExist()
				yield* play.expect(Locator.text("2 issues hidden by filters")).toExist()
				yield* play.fire(role("button", { name: "Clear filters" }), "press", press)
				const [cleared] = play.root.emitted
				expect(cleared?._tag === "RequestedView" && cleared.view.filter.conditions).toEqual([])
				expect(cleared?._tag === "RequestedView" && cleared.view.groupBy).toBe("status")
				const none = yield* Play.make(RecordList, { ...listProps, view: { filter: { match: "all" as const, conditions: [{ key: "status", op: "is" as const, value: ["later"] }] } } })
				yield* none.expect(Locator.text("Nothing matches these filters")).toExist()
				yield* none.expect(Locator.text("3 records hidden by filters")).toExist()
			}),
		))

	it("RecordList: its rows start at the screen's gutter, in line with a large title", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(RecordList, listProps)
				expect(styleOf(play.root.get(Locator.testId("record-i1"))).paddingHorizontal).toBe(light.space.xl)
			}),
		))

	it("RecordList: groups rows by the view; a tap opens, a long press starts selecting, and the bar acts on the selection", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(RecordList, listProps)
				yield* play.expect(role("button", { name: "Todo, 2" })).toExist()
				yield* play.fire(role("button", { name: /^ENG-1 Crash on save/ }), "press", press)
				yield* play.fire(role("button", { name: /^ENG-3 Slow search/ }), "longPress", press)
				yield* play.expect(Locator.text("1 selected")).toExist()
				yield* play.fire(role("checkbox", { name: /^ENG-1 Crash on save/ }), "press", press)
				yield* play.fire(role("button", { name: "Archive" }), "press", press)
				yield* play.fire(role("button", { name: "New issue in Done" }), "press", press)
				yield* play.fire(role("button", { name: "Clear" }), "press", press)
				yield* play.expect(role("toolbar")).toBeAbsent()
				expect(play.root.emitted).toEqual([
					RecordListEvents.RequestedOpen({ item: "i1" }),
					RecordListEvents.Selected({ items: ["i3"] }),
					RecordListEvents.Selected({ items: ["i3", "i1"] }),
					RecordListEvents.RequestedAction({ action: "archive", items: ["i3", "i1"] }),
					RecordListEvents.RequestedCreate({ group: "done" }),
					RecordListEvents.Selected({ items: [] }),
				])
			}),
		))

	it("RecordList: the selection's bar is calm: the count, one Actions menu, and Clear", () =>
		run(
			Effect.gen(function* () {
				const actions = [{ id: "archive", label: "Archive" }, { id: "trash", label: "Delete", tone: "danger" as const }]
				const play = yield* Play.make(RecordList, { ...listProps, actions })
				yield* play.fire(role("button", { name: /^ENG-3 Slow search/ }), "longPress", press)
				yield* play.expect(role("button", { name: "Archive" })).toBeAbsent()
				yield* play.fire(role("button", { name: "Actions" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Delete" }), "press", press)
				expect(play.root.emitted.at(-1)).toEqual(RecordListEvents.RequestedAction({ action: "trash", items: ["i3"] }))
				const full = yield* Play.make(RecordList, { ...listProps, actions, selectionBar: "full" as const })
				yield* full.fire(role("button", { name: /^ENG-3 Slow search/ }), "longPress", press)
				yield* full.expect(role("button", { name: "Archive" })).toExist()
				yield* full.expect(role("button", { name: "Delete" })).toExist()
			}),
		))

	it("RecordList: with the app's menu, a long press opens it: Select, each field's choices, then the app's entries", () =>
		run(
			Effect.gen(function* () {
				const menu = { entries: [{ _tag: "Item" as const, value: "pin", label: "Pin to top" }] }
				const play = yield* Play.make(RecordList, { ...listProps, outcomes: [], shortcuts: [{ key: "s", field: "status" }], menu })
				yield* play.fire(role("button", { name: /^ENG-1 Crash on save/ }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Pin to top" }), "press", press)
				yield* play.fire(role("button", { name: /^ENG-3 Slow search/ }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Status" }), "press", press)
				yield* play.fire(role("radio", { name: "Done" }), "press", press)
				yield* play.fire(role("button", { name: /^ENG-1 Crash on save/ }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Select" }), "press", press)
				yield* play.expect(Locator.text("1 selected")).toExist()
				const [, edit] = play.root.emitted
				expect(play.root.emitted).toEqual([
					RecordListEvents.RequestedAction({ action: "pin", items: ["i1"] }),
					RecordListEvents.RequestedEdit({ request: edit?._tag === "RequestedEdit" ? edit.request : "", item: "i3", key: "status", value: "done" }),
					RecordListEvents.Selected({ items: ["i1"] }),
				])
			}),
		))

	it("RecordList: a value being written, or that couldn't be, says so in its place", () =>
		run(
			Effect.gen(function* () {
				const summary = { key: "summary", label: "Summary", kind: "text" as const, ai: { preset: "summary" as const } }
				const records = [
					{ ...issues[0]!, values: { ...issues[0]!.values, summary: "old" }, cells: { summary: { status: "generating" as const } } },
					{ ...issues[1]!, values: { ...issues[1]!.values, summary: "" }, cells: { summary: { status: "error" as const, note: "No credits left" } } },
				]
				const play = yield* Play.make(RecordList, { ...listProps, records, fields: [...fields, summary], columns: [{ key: "summary" }] })
				yield* play.expect(Locator.text("✦ Writing…")).toExist()
				yield* play.expect(Locator.text("✦ No credits left")).toExist()
				yield* play.expect(Locator.text("old", { exact: false })).toBeAbsent()
			}),
		))

	it("RecordList: a text value, such as an AI summary, reads as a line under the chips, not a chip", () =>
		run(
			Effect.gen(function* () {
				const summary = { key: "summary", label: "Summary", kind: "text" as const, ai: { preset: "summary" as const } }
				const sentence = "Status Done, owner Theo Lambert, start Nov 30, due Dec 2."
				const records = [{ ...issues[0]!, values: { ...issues[0]!.values, summary: sentence } }]
				const play = yield* Play.make(RecordList, { ...listProps, records, fields: [...fields, summary], columns: [{ key: "summary" }] })
				const line = play.root.get(Locator.testId("prose-i1-summary"))
				expect(line.props?.["numberOfLines"]).toBe(2)
				expect(styleOf(line).borderWidth).toBeUndefined()
				yield* play.expect(Locator.text(`✦ ${sentence}`)).toExist()
			}),
		))

	it("RecordList: with refreshing set, a pull asks for a reload, once until it's done", () =>
		run(
			Effect.gen(function* () {
				const plain = yield* Play.make(RecordList, listProps)
				yield* plain.expect(Locator.testId("pull-to-refresh")).toBeAbsent()
				const idle = yield* Play.make(RecordList, { ...listProps, refreshing: false })
				yield* idle.fire(Locator.testId("pull-to-refresh"), "refresh", {})
				expect(idle.root.emitted).toEqual([RecordListNativeEvents.RequestedRefresh()])
				const busy = yield* Play.make(RecordList, { ...listProps, refreshing: true })
				yield* busy.fire(Locator.testId("pull-to-refresh"), "refresh", {})
				expect(busy.root.emitted).toEqual([])
			}),
		))

	it("RecordList: a group folds its rows away; with no records it says so and offers to create one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(RecordList, listProps)
				yield* play.fire(role("button", { name: "Todo, 2" }), "press", press)
				yield* play.expect(role("button", { name: /^ENG-1/ })).toBeAbsent()
				yield* play.expect(role("button", { name: /^ENG-2/ })).toExist()
				const empty = yield* Play.make(RecordList, { label: "Issues", records: [], fields, empty: { title: "No issues", create: "New issue" } })
				yield* empty.expect(Locator.text("No issues")).toExist()
				yield* empty.fire(role("button", { name: "New issue" }), "press", press)
				expect(empty.root.emitted).toEqual([RecordListEvents.RequestedCreate({})])
			}),
		))

	it("Timeline: bars fit the screen; a drag moves a bar by days, a screen reader nudges it, and the toolbar pages", () =>
		run(
			Effect.gen(function* () {
				const dated: ReadonlyArray<Property> = [
					{ key: "start", label: "Start", kind: "date" },
					{ key: "end", label: "End", kind: "date" },
				]
				const projects: ReadonlyArray<Item> = [
					{ id: "p1", title: "Launch", values: { start: "2026-03-02", end: "2026-03-08" } },
					{ id: "p2", title: "Docs", values: { start: null, end: null } },
				]
				const play = yield* Play.make(Timeline, { label: "Projects", records: projects, fields: dated, from: "2026-03-01", to: "2026-03-30", today: "2026-03-10" })
				// 30 days across 300 points: 10 a day
				yield* play.fire(Locator.testId("timeline-axis"), "layout", { layout: { x: 0, y: 0, width: 300, height: 28 } })
				const launch = role("button", { name: /^Launch: / })
				yield* play.fire(launch, "panStart", gesture(0))
				yield* play.fire(launch, "pan", gesture(-21))
				// the axis names the days the bar would start and end on
				yield* play.expect(Locator.text("Feb 28").pipe(Locator.inside(Locator.testId("timeline-axis")))).toExist()
				yield* play.expect(Locator.text("Mar 6").pipe(Locator.inside(Locator.testId("timeline-axis")))).toExist()
				yield* play.fire(launch, "panEnd", gesture(-21))
				yield* play.expect(Locator.testId("edge-start")).toBeAbsent()
				yield* play.fire(role("button", { name: "Earlier" }), "press", press)
				yield* play.fire(role("button", { name: /^Docs: no dates/ }), "press", press)
				yield* play.fire(role("button", { name: /^Launch: / }), "accessibilityAction", { actionName: "later" })
				expect(play.root.emitted.map((e) => (e._tag === "RequestedEdit" ? [e.item, e.key, e.value] : e))).toEqual([
					// dragged two days earlier
					["p1", "start", "2026-02-28"],
					["p1", "end", "2026-03-06"],
					TimelineEvents.RequestedRange({ from: "2026-01-30", to: "2026-02-28" }),
					["p2", "start", "2026-03-10"],
					["p2", "end", "2026-03-16"],
					// then a day later, from where the drag left it
					["p1", "start", "2026-03-01"],
					["p1", "end", "2026-03-07"],
				])
			}),
		))

	it("Search: typing searches, a source filters, a scope fills the field and offers its values, and a tap opens", () =>
		run(
			Effect.gen(function* () {
				const results = [
					{ id: "r1", title: "Launch plan", source: "Docs", meta: "2d" },
					{ id: "r2", title: "Launch retro", source: "Docs" },
				]
				const play = yield* Play.make(Search, {
					query: "launch",
					results,
					status: "ready",
					sources: [{ id: "docs", label: "Docs", count: 2 }],
					scopes: [{ token: "from:", label: "From", values: [{ value: "@maya", label: "Maya" }] }],
					can: ["ask"],
				})
				yield* play.fire(role("button", { name: "Docs 2" }), "press", press)
				yield* play.fire(role("button", { name: "Narrow by from" }), "press", press)
				yield* play.fire(role("button", { name: "Maya" }), "press", press)
				yield* play.fire(role("button", { name: /^Launch plan/ }), "press", press)
				yield* play.fire(role("button", { name: "✦ Ask AI about “launch”" }), "press", press)
				expect(play.root.emitted).toEqual([
					SearchEvents.RequestedSearch({ query: "launch", sources: ["docs"] }),
					SearchEvents.RequestedSearch({ query: "launch from:@maya", sources: [] }),
					SearchEvents.RequestedOpen({ id: "r1" }),
					SearchEvents.RequestedAsk({ query: "launch" }),
				])
				const empty = yield* Play.make(Search, { query: "", results: [], status: "idle", recent: ["roadmap"] })
				yield* empty.fire(role("button", { name: "roadmap" }), "press", press)
				expect(empty.root.emitted).toEqual([SearchEvents.RequestedSearch({ query: "roadmap", sources: [] })])
			}),
		))

	it("ViewToolbar: a saved view switches; a filter is added and edited in a sheet; Display groups and sorts; Save keeps the change", () =>
		run(
			Effect.gen(function* () {
				const view = { layout: "list" as const, filter: { match: "all" as const, conditions: [] }, sort: [], groupBy: null, hidden: [] }
				const props = {
					label: "Issues",
					fields,
					view: { layout: "list" as const, filter: { match: "all" as const, conditions: [{ key: "status", op: "is" as const, value: ["todo"] }] } },
					views: [
						{ id: "all", label: "All", view },
						{ id: "mine", label: "Mine", view },
					],
					active: "all",
					count: { shown: 2, total: 3 },
				}
				const play = yield* Play.make(ViewToolbar, props)
				yield* play.expect(Locator.text("2 of 3 records")).toExist()
				yield* play.fire(role("button", { name: "Mine" }), "press", press)
				yield* play.fire(role("button", { name: "Save" }), "press", press)
				yield* play.fire(role("button", { name: "Status is Todo" }), "press", press)
				yield* play.fire(role("checkbox", { name: "Done" }), "press", press)
				yield* play.fire(role("button", { name: "Display" }), "press", press)
				yield* play.fire(role("radio", { name: "Status" }).pipe(Locator.inside(role("radiogroup", { name: "Group by" }))), "press", press)
				const [select, save, edit, group] = play.root.emitted
				expect(select).toEqual(ViewToolbarEvents.RequestedSelectView({ view: "mine" }))
				expect(save?._tag === "RequestedSaveView" && save.view).toBe("all")
				expect(edit?._tag === "RequestedView" && edit.view.filter.conditions[0]?.value).toEqual(["todo", "done"])
				expect(group?._tag === "RequestedView" && group.view.groupBy).toBe("status")
			}),
		))

	it("ViewToolbar: the shown view's sheet gives it an icon and a color; its chip wears them", () =>
		run(
			Effect.gen(function* () {
				const saved = { layout: "list" as const, filter: { match: "all" as const, conditions: [] }, sort: [], groupBy: null, hidden: [] }
				const play = yield* Play.make(ViewToolbar, {
					label: "Issues", fields, active: "all", view: saved,
					views: [{ id: "all", label: "All", view: saved, icon: "flag" as const }, { id: "mine", label: "Mine", view: saved }],
				})
				yield* play.fire(role("button", { name: "All" }), "press", press)
				yield* play.fire(role("radio", { name: "Star" }), "press", press)
				yield* play.fire(role("radio", { name: "Green" }), "press", press)
				// the mark just picked asks for nothing; a color keeps the icon picked before it, while the app saves
				yield* play.fire(role("radio", { name: "Green" }), "press", press)
				expect(play.root.emitted).toEqual([
					ViewToolbarEvents.RequestedMarkView({ view: "all", mark: { icon: "star", tone: null } }),
					ViewToolbarEvents.RequestedMarkView({ view: "all", mark: { icon: "star", tone: "green" } }),
				])
			}),
		))

	it("ViewToolbar: Save as new opens named after what the view shows", () =>
		run(
			Effect.gen(function* () {
				const saved = { layout: "list" as const, filter: { match: "all" as const, conditions: [] }, sort: [], groupBy: null, hidden: [] }
				const play = yield* Play.make(ViewToolbar, {
					label: "Issues", fields, active: "all", views: [{ id: "all", label: "All", view: saved }],
					view: { layout: "list" as const, filter: { match: "all" as const, conditions: [{ key: "status", op: "is" as const, value: ["todo"] }] } },
				})
				yield* play.fire(role("button", { name: "Save as new" }), "press", press)
				yield* play.fire(role("button", { name: "Save view" }), "press", press)
				const [save] = play.root.emitted
				expect(save?._tag === "RequestedSaveView" && save.label).toBe("Todo")
			}),
		))

	it("ViewToolbar: Display picks which finished records show, the latest first, and empty groups", () =>
		run(
			Effect.gen(function* () {
				const view = { layout: "list" as const, groupBy: "status" }
				const play = yield* Play.make(ViewToolbar, { label: "Issues", fields, view, completion: { key: "status", values: ["done"], at: "due" } })
				yield* play.fire(role("button", { name: "Display" }), "press", press)
				yield* play.fire(role("radio", { name: "Past week" }).pipe(Locator.inside(role("radiogroup", { name: "Finished" }))), "press", press)
				yield* play.fire(role("switch", { name: "Latest finished first" }), "change", { checked: true })
				yield* play.fire(role("switch", { name: "Show empty groups" }), "change", { checked: true })
				const [window, latest, empty] = play.root.emitted
				expect(window?._tag === "RequestedView" && window.view.completed).toBe("week")
				expect(latest?._tag === "RequestedView" && latest.view.completedByRecency).toBe(true)
				expect(empty?._tag === "RequestedView" && empty.view.emptyGroups).toBe(true)
			}),
		))

	it("ViewToolbar: a display changed from the default shows a dot, and the sheet offers Reset and Make default", () =>
		run(
			Effect.gen(function* () {
				const filter = { match: "all" as const, conditions: [{ key: "status", op: "is" as const, value: ["todo"] }] }
				const play = yield* Play.make(ViewToolbar, { label: "Issues", fields, view: { layout: "list" as const, groupBy: null, filter }, defaultView: { layout: "list" as const, groupBy: "status" }, can: ["makeDefault" as const] })
				yield* play.expect(Locator.testId("display-changed")).toExist()
				yield* play.fire(role("button", { name: "Display" }), "press", press)
				yield* play.fire(role("button", { name: "Reset" }), "press", press)
				yield* play.fire(role("button", { name: "Make default" }), "press", press)
				const [reset, made] = play.root.emitted
				expect(reset?._tag === "RequestedView" && [reset.view.groupBy, reset.view.filter]).toEqual(["status", filter])
				expect(made?._tag === "RequestedMakeDefault" && made.view.groupBy).toBe(null)
				const same = yield* Play.make(ViewToolbar, { label: "Issues", fields, view: { layout: "list" as const, groupBy: "status" }, defaultView: { layout: "list" as const, groupBy: "status" } })
				yield* same.expect(Locator.testId("display-changed")).toBeAbsent()
			}),
		))

	it("ViewToolbar: a value list counts each choice, keeps the picked ones first, and folds the empty ones", () =>
		run(
			Effect.gen(function* () {
				const records: ReadonlyArray<Item> = [
					{ id: "a", title: "Rotate the signing key", values: { labels: ["ui"], status: "done" } },
					{ id: "b", title: "Retry the webhook", values: { labels: ["ui"], status: "todo" } },
					{ id: "c", title: "Trim the export", values: { labels: [], status: "todo" } },
				]
				const play = yield* Play.make(ViewToolbar, {
					label: "Issues",
					fields,
					items: records,
					view: { layout: "list" as const, filter: { match: "all" as const, conditions: [{ key: "labels", op: "hasAny" as const, value: ["bug"] }] } },
				})
				yield* play.fire(role("button", { name: "Labels has Bug" }), "press", press)
				// Bug is picked, so it leads even with no records; UI has two
				yield* play.expect(role("checkbox", { name: "Bug, 0" })).toExist()
				yield* play.expect(role("checkbox", { name: "UI, 2" })).toExist()
				const native = yield* Play.make(ViewToolbar, {
					label: "Issues",
					fields,
					items: records,
					view: { layout: "list" as const, filter: { match: "all" as const, conditions: [{ key: "status", op: "is" as const, value: [] }, { key: "labels", op: "hasAny" as const, value: ["ui"] }] } },
				})
				yield* native.fire(role("button", { name: "Status is" }), "press", press)
				// under "Labels has UI" no Todo is left out: both statuses have one
				yield* native.expect(role("checkbox", { name: "Todo, 1" })).toExist()
				yield* native.expect(role("checkbox", { name: "Done, 1" })).toExist()
				const folded = yield* Play.make(ViewToolbar, {
					label: "Issues",
					fields,
					items: records.filter((r) => r.id !== "a"),
					view: { layout: "list" as const, filter: { match: "all" as const, conditions: [{ key: "status", op: "is" as const, value: [] }] } },
				})
				yield* folded.fire(role("button", { name: "Status is" }), "press", press)
				yield* folded.expect(role("checkbox", { name: "Done, 0" })).toBeAbsent()
				yield* folded.fire(role("button", { name: "Show 1 with no matches" }), "press", press)
				yield* folded.expect(role("checkbox", { name: "Done, 0" })).toExist()
			}),
		))

	it("ViewToolbar: a date field offers quick picks with counts and takes words; typing in Filter finds values", () =>
		run(
			Effect.gen(function* () {
				const records: ReadonlyArray<Item> = [
					{ id: "a", title: "Rotate the signing key", values: { due: "2026-12-09", labels: ["ui"] } },
					{ id: "b", title: "Retry the webhook", values: { due: "2026-11-20", labels: [] } },
					{ id: "c", title: "Trim the export", values: { due: null, labels: [] } },
				]
				const base = { label: "Issues", fields, items: records, today: "2026-12-10" }
				const dated = yield* Play.make(ViewToolbar, { ...base, view: { layout: "list" as const, filter: { match: "all" as const, conditions: [{ key: "due", op: "is" as const, value: null }] } } })
				yield* dated.fire(role("button", { name: "Due date is" }), "press", press)
				yield* dated.expect(role("radio", { name: "Since a week ago, 1" })).toExist()
				yield* dated.expect(role("radio", { name: "Since a month ago, 2" })).toExist()
				yield* dated.fire(role("radio", { name: "No date, 1" }), "press", press)
				yield* dated.fire(Locator.testId("filter-date-words"), "input", { value: "3 days ago" })
				yield* dated.fire(Locator.testId("filter-date-words"), "submit", { value: "3 days ago" })
				const [noDate, typed] = dated.root.emitted
				expect(noDate?._tag === "RequestedView" && noDate.view.filter.conditions[0]).toEqual({ key: "due", op: "isEmpty", value: null })
				expect(typed?._tag === "RequestedView" && typed.view.filter.conditions[0]).toEqual({ key: "due", op: "after", value: "2026-12-07" })
				const add = yield* Play.make(ViewToolbar, { ...base, view: { layout: "list" as const } })
				yield* add.fire(role("button", { name: "+ Filter" }), "press", press)
				yield* add.fire(Locator.testId("filter-find-field"), "input", { value: "bu" })
				yield* add.fire(role("radio", { name: "Labels › Bug" }), "press", press)
				yield* add.fire(role("button", { name: "+ Filter" }), "press", press)
				yield* add.fire(Locator.testId("filter-find-field"), "input", { value: "webhook" })
				yield* add.fire(role("radio", { name: "Title contains “webhook”" }), "press", press)
				const [found, title] = add.root.emitted
				expect(found?._tag === "RequestedView" && found.view.filter.conditions).toEqual([{ key: "labels", op: "hasAny", value: ["bug"] }])
				expect(title?._tag === "RequestedView" && title.view.filter.conditions).toEqual([{ key: "title", op: "contains", value: "webhook" }])
			}),
		))

	it("ViewToolbar: the shown view's chip, past the row's end, scrolls into sight", () =>
		run(
			Effect.gen(function* () {
				const view = { layout: "list" as const, filter: { match: "all" as const, conditions: [] }, sort: [], groupBy: null, hidden: [] }
				const views = ["Open", "Mine", "Bugs", "Later", "Shipped"].map((label) => ({ id: label.toLowerCase(), label, view }))
				const play = yield* Play.make(ViewToolbar, { label: "Issues", fields, view, views, active: "shipped" })
				const device = yield* TestDevice.TestDevice
				yield* play.fire(role("toolbar", { name: "Issues views" }), "layout", { layout: { x: 0, y: 0, width: 300, height: 44 } })
				yield* play.fire(role("button", { name: "Shipped" }), "layout", { layout: { x: 420, y: 0, width: 80, height: 44 } })
				const scrolls = device.log().flatMap((e) => (e._tag === "Command" && e.name === "scrollTo" ? [e.args[0]] : []))
				expect(scrolls.length).toBe(1)
				expect(scrolls[0]).toBeGreaterThan(200)
			}),
		))
})
