import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, type Play } from "effect/ui/testing"
import { type Effect, Redacted, Schema } from "effect"
import type { CommandItem } from "../../src/CommandMenu.core.ts"
import type { GalleryProps } from "../../src/Gallery.core.ts"
import type { InboxProps } from "../../src/Inbox.core.ts"
import type { LightboxProps } from "../../src/Lightbox.core.ts"
import type { MenuEntry } from "../../src/Menu.core.ts"
import type { PickerOption } from "../../src/Picker.core.ts"
import type { SettingItem } from "../../src/SettingList.core.ts"
import { Avatar } from "../../src/native/Avatar.ts"
import { Badge } from "../../src/native/Badge.ts"
import { Button } from "../../src/native/Button.ts"
import { Callout } from "../../src/native/Callout.ts"
import { Chart } from "../../src/native/Chart.ts"
import { Checkbox } from "../../src/native/Checkbox.ts"
import { CheckboxGroup } from "../../src/native/CheckboxGroup.ts"
import { Chip, ChipList } from "../../src/native/Chip.ts"
import { CommandMenu } from "../../src/native/CommandMenu.ts"
import { ContextMenu } from "../../src/native/ContextMenu.ts"
import { CountBadge, CountOverlay } from "../../src/native/CountBadge.ts"
import { DatePicker } from "../../src/native/DatePicker.ts"
import { DescriptionList } from "../../src/native/DescriptionList.ts"
import { ConfirmDialog, Dialog } from "../../src/native/Dialog.ts"
import { EmptyState } from "../../src/native/EmptyState.ts"
import { Gallery } from "../../src/native/Gallery.ts"
import { GlyphView } from "../../src/native/Glyph.ts"
import { Icon } from "../../src/native/Icon.ts"
import { Inbox } from "../../src/native/Inbox.ts"
import { Lightbox } from "../../src/native/Lightbox.ts"
import { Menu } from "../../src/native/Menu.ts"
import { Meter, MeterBreakdown } from "../../src/native/Meter.ts"
import { NumberInput } from "../../src/native/NumberInput.ts"
import { OneTimeCode } from "../../src/native/OneTimeCode.ts"
import { PieChart } from "../../src/native/PieChart.ts"
import { Picker } from "../../src/native/Picker.ts"
import { Popover } from "../../src/native/Popover.ts"
import { Progress, ProgressCircle } from "../../src/native/Progress.ts"
import { RadioGroup } from "../../src/native/RadioGroup.ts"
import { SegmentedControl } from "../../src/native/SegmentedControl.ts"
import { Separator } from "../../src/native/Separator.ts"
import { SettingList } from "../../src/native/SettingList.ts"
import { SettingsBody, SettingsSaveBar, SettingsSection } from "../../src/native/Settings.ts"
import { Sheet } from "../../src/native/Sheet.ts"
import { Skeleton, SkeletonGroup, SkeletonList } from "../../src/native/Skeleton.ts"
import { Slider } from "../../src/native/Slider.ts"
import { Sparkline } from "../../src/native/Sparkline.ts"
import { StatusBadge } from "../../src/native/StatusBadge.ts"
import { Switch } from "../../src/native/Switch.ts"
import { TagInput } from "../../src/native/TagInput.ts"
import { TextField } from "../../src/native/TextField.ts"
import { type Theme, themed, themeOf, themeSource } from "../../src/native/Theme.ts"
import { TimePicker } from "../../src/native/TimePicker.ts"
import { Toggle } from "../../src/native/Toggle.ts"
import { showToast, ToastProvider, Toaster } from "../../src/native/Toast.ts"
import { ToggleGroup } from "../../src/native/ToggleGroup.ts"

// What each piece's Phone preview shows: a small screen that draws it, as the browser's preview does.
// scripts/phones.ts mounts it on TestHost in Node, inside a ThemeProvider, and draws the tree.

export const Message = UiSchema.TaggedEnum({ Noop: {} })
export type Message = typeof Message.Type
const noop = Message.Noop()
const none = () => noop

// a demo may draw pieces that need what the app gives them (a router, the toast provider)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Draw = (h: Native.H<Message>) => Native.NoTextInput<Message, any>

export interface Demo {
	readonly view: Draw
	/** presses the screen into the state shown, such as a menu open */
	readonly act?: (play: Play.Play<unknown, Message, never, never>) => Effect.Effect<void, unknown>
}

const styles = themed((t: Theme) => ({
	body: { gap: t.space.xl, padding: t.space.xl },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.md },
} as const))

/** A screen of stacked rows, padded like an app's. */
const screen = (...rows: ReadonlyArray<Draw>): Demo => ({ view: (h) => h.view.style(styles(themeOf(h)).body).children(...rows.map((row) => row(h))) })

const row = (...items: ReadonlyArray<Draw>): Draw => (h) => h.view.style(styles(themeOf(h)).row).children(...items.map((item) => item(h)))

/** A stateful piece, optionally pressed into a state first. */
const scene = (view: Draw, act?: Demo["act"]): Demo => (act === undefined ? { view } : { view, act })

/** The same, padded like a screen's content. */
const padded = (view: Draw, act?: Demo["act"]): Demo => scene((h) => h.view.style(styles(themeOf(h)).body).children(view(h)), act)

const press = (name: string): Demo["act"] => (play) =>
	play.fire(Locator.make(name, (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "button" && n.props?.["accessibilityLabel"] === name)), "press", { x: 0, y: 0 })

// ---- data ---------------------------------------------------------------------------------------

const commands: ReadonlyArray<CommandItem> = [
	{ id: "new", label: "New issue", group: "Issue", shortcut: ["C"] },
	{ id: "status", label: "Change status…", group: "Issue" },
	{ id: "assign", label: "Assign to…", group: "Issue" },
	{ id: "archive", label: "Archive", group: "Issue", disabled: "Only admins" },
	{ id: "go-inbox", label: "Go to inbox", group: "Navigation" },
	{ id: "go-settings", label: "Go to settings", group: "Navigation" },
]

const inbox: InboxProps = {
	label: "Inbox",
	now: "2026-11-30T10:00:00Z",
	items: [
		{ id: "a", prefix: "ENG-41", title: "Export to CSV drops the last row", summary: "Scout needs a decision", at: "2026-11-30T09:40:00Z", read: false, needsYou: true, href: "/", actions: [{ id: "allow", label: "Allow", tone: "accent" }, { id: "deny", label: "Deny" }] },
		{ id: "b", prefix: "ENG-38", title: "Dark mode flickers on load", summary: "Ada mentioned you", at: "2026-11-30T08:10:00Z", read: false, href: "/" },
		{ id: "c", prefix: "DES-12", title: "New onboarding illustrations", summary: "Ben asked for review", at: "2026-11-29T16:00:00Z", read: true, href: "/" },
		{ id: "d", prefix: "ENG-30", title: "Flaky upload test", summary: "Completed since", closed: "Completed since", at: "2026-11-28T12:00:00Z", read: true, href: "/" },
	],
}

const entries: ReadonlyArray<MenuEntry> = [
	{ _tag: "Item", value: "rename", label: "Rename", description: "Give it a new name" },
	{ _tag: "Item", value: "duplicate", label: "Duplicate" },
	{ _tag: "Checkbox", value: "pinned", label: "Pinned", checked: true },
	{ _tag: "Separator" },
	{ _tag: "Submenu", value: "move", label: "Move to", entries: [{ _tag: "Item", value: "archive", label: "Archive" }] },
	{ _tag: "Item", value: "delete", label: "Delete", tone: "danger" },
]

const status = (value: string, label: string, progress: number): PickerOption => ({ value, label, glyph: { _tag: "Ring", color: "#5e6ad2", progress, label } })

const settings: ReadonlyArray<SettingItem> = [
	{ id: "digest", label: "Weekly digest", description: "A summary every Monday", on: true },
	{ id: "mentions", label: "Mentions", description: "When someone mentions you", on: false },
	{ id: "lang", label: "Language", options: [{ value: "en", label: "English" }, { value: "de", label: "German" }], value: "en" },
	{ id: "sso", label: "Single sign-on", on: true, readOnly: "Only the Owner can change this." },
]

const photos: LightboxProps = {
	label: "Photos of the flat",
	items: ["Kitchen", "Hall", "Bedroom", "Balcony"].map((alt, i) => ({ id: `p${i}`, src: `/p${i}.jpg`, alt, width: 1200, height: 900 })),
}

const projects: GalleryProps = {
	label: "Projects",
	records: [
		{ id: "r1", title: "Atlas", prefix: "PRJ-1", values: { cover: "/atlas.jpg", status: "live", budget: 12000 } },
		{ id: "r2", title: "Beacon", prefix: "PRJ-2", values: { status: "draft", budget: 4800 } },
		{ id: "r3", title: "Comet", prefix: "PRJ-3", values: { cover: "/comet.jpg", status: "live", budget: 300 } },
		{ id: "r4", title: "Delta", prefix: "PRJ-4", values: { cover: "/delta.jpg", status: "draft", budget: 950 } },
	],
	fields: [
		{ key: "cover", label: "Cover", kind: "attachment" },
		{ key: "status", label: "Status", kind: "select", options: [{ value: "live", label: "Live" }, { value: "draft", label: "Draft" }] },
		{ key: "budget", label: "Budget", kind: "number" },
	],
	view: { cover: "cover" },
	create: "New project",
}

// ---- stateful screens -----------------------------------------------------------------------------

const MenuScreen = Native.component({ name: "PhoneContextMenu", model: Schema.Struct({}), message: Message, reads: { theme: themeSource } }).make({
	init: () => ({}),
	update: { Noop: ($) => $.model },
	view: (h) =>
		h.view.style(styles(themeOf(h)).body).children(
			ContextMenu(h, {
				state: { open: true, target: "website", submenu: null },
				title: "Website",
				entries,
				onStateChange: none,
				onSelect: none,
				view: () => [h.text.children("Website")],
			}),
		),
})

const ToastMessage = UiSchema.TaggedEnum({ Archived: {} })
const Poster = Native.component({ name: "PhoneToastPoster", model: Schema.Struct({}), message: ToastMessage, reads: { theme: themeSource } }).make({
	init: () => ({}),
	update: { Archived: ($) => $.send(ToastProvider, showToast({ id: "archived", title: "Issue archived", description: "ENG-41 moved to the archive.", variant: "success", timeout: 0 })) },
	view: (h) => h.view.style(styles(themeOf(h)).body).children(Button(h, { label: "Archive", onPress: ToastMessage.Archived() })),
})

// ---- the demos ------------------------------------------------------------------------------------

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"]
const revenue = [42, 46, 45, 51, 58, 61, 66, 72]
const costs = [30, 31, 35, 34, 36, 38, 37, 40]
const usd = { style: "currency", currency: "USD", digits: 0 } as const
const seriesOf = (id: string, label: string, values: ReadonlyArray<number>, extra: { readonly line?: "dashed"; readonly mark?: "line"; readonly axis?: "end" } = {}) => ({
	id, label, points: months.map((x, i) => ({ x, y: (values[i] ?? 0) * 1000 })), ...extra,
})
const plans = [
	{ id: "free", label: "Free", value: 1240 },
	{ id: "pro", label: "Pro", value: 620 },
	{ id: "team", label: "Team", value: 310 },
	{ id: "enterprise", label: "Enterprise", value: 74 },
]

export const demos: Readonly<Record<string, Demo>> = {
	"line-chart": screen((h) => Chart(h, { type: "line", label: "Revenue and costs", series: [seriesOf("revenue", "Revenue", revenue), seriesOf("costs", "Costs", costs, { line: "dashed" })], format: usd, width: 340, onSelect: none })),
	"area-chart": screen((h) => Chart(h, { type: "area", label: "Revenue by plan", stacked: "stacked", series: [seriesOf("pro", "Pro", costs), seriesOf("team", "Team", revenue.map((v) => v / 2))], format: usd, width: 340, curve: "smooth" })),
	"bar-chart": screen((h) => Chart(h, { type: "bar", label: "Signups by month", series: [seriesOf("signups", "Signups", revenue)], width: 340, active: "Jun", onSelect: none })),
	"combo-chart": screen((h) => Chart(h, { type: "combo", label: "Orders and conversion", series: [seriesOf("orders", "Orders", revenue), { ...seriesOf("rate", "Conversion", costs, { mark: "line", axis: "end" }), points: months.map((x, i) => ({ x, y: (costs[i] ?? 0) / 1000 })) }], endFormat: { style: "percent" }, width: 340 })),
	"donut-chart": screen((h) => PieChart(h, { label: "Customers by plan", data: plans, center: "customers", onSelect: none })),
	sparkline: screen(row(
		(h) => Sparkline(h, { label: "Signups, last 8 months", values: revenue, area: true }),
		(h) => Sparkline(h, { label: "Costs, last 8 months", values: costs, extremes: true, color: 2, width: 96 }),
	)),
	button: screen(
		row(
			(h) => Button(h, { label: "Save", tone: "accent", onPress: noop }),
			(h) => Button(h, { label: "Cancel", onPress: noop }),
			(h) => Button(h, { label: "Details", emphasis: "ghost", onPress: noop }),
		),
		row(
			(h) => Button(h, { label: "Approve", tone: "success", emphasis: "soft", onPress: noop }),
			(h) => Button(h, { label: "Learn more", tone: "info", emphasis: "outline", onPress: noop }),
			(h) => Button(h, { label: "Delete", tone: "danger", onPress: noop }),
		),
		row((h) => Button(h, { label: "Add", iconOnly: true, icon: Icon(h, "plus"), onPress: noop }), (h) => Button(h, { label: "Off", disabled: true, onPress: noop })),
	),
	input: screen(
		(h) => TextField(h, { label: "Name", value: "", placeholder: "Ada Lovelace", onChange: none }),
		(h) => TextField(h, { label: "Email", value: "ada@", required: true, description: "For receipts.", error: "Enter an email address.", onChange: none }),
	),
	switch: screen(
		(h) => Switch(h, { checked: true, label: "Weekly digest", description: "A summary every Monday", onToggle: none }),
		(h) => Switch(h, { checked: false, label: "Mentions", onToggle: none }),
	),
	sheet: screen(
		(h) => h.text.children("Issues"),
		(h) => Sheet(h, {
			open: true,
			title: "Filters",
			description: "Narrow the list to what matters now.",
			onOpenChange: none,
			children: [TextField(h, { label: "Search", value: "", placeholder: "Title or ID", onChange: none }), Switch(h, { checked: true, label: "Only mine", onToggle: none })],
			footer: [Button(h, { label: "Reset", onPress: noop }), Button(h, { label: "Apply", tone: "accent", onPress: noop })],
		}),
	),
	badge: screen(row(
		(h) => Badge(h, { label: "Paid", tone: "success", dot: true }),
		(h) => Badge(h, { label: "Beta", emphasis: "solid" }),
		(h) => Badge(h, { label: "Overdue", tone: "danger" }),
		(h) => Badge(h, { label: "Draft" }),
	)),
	status: screen(row(
		(h) => StatusBadge(h, { label: "Running", tone: "success" }),
		(h) => StatusBadge(h, { label: "Queued", tone: "info" }),
		(h) => StatusBadge(h, { label: "Failed", tone: "danger" }),
	)),
	separator: screen(
		(h) => h.text.children("Above"),
		(h) => Separator(h),
		(h) => h.text.children("Below"),
		(h) => Separator(h, { label: "New", tone: "accent" }),
	),
	"count-badge": screen(row(
		(h) => CountBadge(h, { count: 3, noun: "message" }),
		(h) => CountBadge(h, { count: 120, noun: "notification" }),
		(h) => CountOverlay(h, { dot: true, label: "New activity" }, Icon(h, "bell", 22)),
	)),
	toggle: screen(row(
		(h) => Toggle(h, { label: "Pin", pressed: true, onPress: noop }),
		(h) => Toggle(h, { label: "Mute", pressed: false, onPress: noop }),
	)),
	"toggle-group": screen((h) => ToggleGroup(h, {
		label: "Text style",
		multiple: true,
		value: ["bold"],
		items: [{ value: "bold", label: "Bold" }, { value: "italic", label: "Italic" }, { value: "strike", label: "Strike", disabled: true }],
		onChange: none,
	})),
	"segmented-control": screen((h) => SegmentedControl(h, {
		label: "View",
		value: "list",
		options: [{ value: "list", label: "List" }, { value: "board", label: "Board", count: 3 }, { value: "chart", label: "Chart" }],
		onChange: none,
	})),
	"radio-group": screen((h) => RadioGroup(h, {
		label: "Plan",
		value: "pro",
		options: [{ value: "free", label: "Free" }, { value: "pro", label: "Pro", description: "$8 a month" }, { value: "team", label: "Team", description: "$20 a seat" }],
		onChange: none,
	})),
	checkbox: screen(
		(h) => Checkbox(h, { label: "Remember me", checked: true, onToggle: none }),
		(h) => Checkbox(h, { label: "Send a copy to my email", checked: false, onToggle: none }),
	),
	"checkbox-group": screen((h) => CheckboxGroup(h, {
		legend: "Email me about",
		all: "Everything",
		value: ["news"],
		options: [{ value: "news", label: "News" }, { value: "tips", label: "Tips", description: "Once a week" }, { value: "sales", label: "Sales" }],
		onChange: none,
	})),
	"number-input": screen((h) => NumberInput(h, { label: "Seats", value: 2, min: 1, max: 10, onChange: none })),
	"one-time-code": screen((h) => OneTimeCode(h, { label: "Verification code", value: Redacted.make("4821"), hint: "We sent it to your phone", onChange: none })),
	slider: screen(
		(h) => Slider(h, { key: "volume", label: "Volume", value: 40, step: 10, format: (n) => `${n}%`, onMove: none }),
		(h) => Slider(h, { key: "price", label: "Price", value: [20, 60] as const, marks: [{ value: 0, label: "$0" }, { value: 100, label: "$100" }], onMove: none }),
	),
	"tag-input": screen((h) => TagInput(h, { props: { label: "Labels", tags: ["design", "docs"], suggestions: ["design", "docs", "api"], max: 5 } })),
	avatar: screen(row(
		(h) => Avatar(h, { id: "ada", name: "Ada Lovelace", presence: "active", size: "lg" }),
		(h) => Avatar(h, { id: "ben", name: "Ben Ito", presence: "away", size: "lg" }),
		(h) => Avatar(h, { id: "bot", name: "Triage agent", agent: true, size: "lg" }),
		(h) => Avatar(h, { id: "cy", name: "Cy Park" }),
	)),
	// a chip that links needs the app's router; these only press
	chip: screen((h) => ChipList(h, { label: "Filters" }, [
		Chip(h, { label: "Status: Open", onRemove: noop }),
		Chip(h, { label: "Remote", selected: true, onPress: noop }),
		Chip(h, { label: "Full time", onPress: noop }),
	] as never)),
	skeleton: screen(
		(h) => SkeletonGroup(h, { label: "Loading issues" }).children(Skeleton(h, { shape: "circle" }), Skeleton(h, { text: "base", lines: 3 })),
		(h) => SkeletonList(h, { label: "Loading members", shape: "rows", count: 3 }),
	),
	progress: screen(
		(h) => Progress(h, { label: "Uploading", value: 62, tone: "success" }),
		(h) => Progress(h, { label: "Preparing", value: null }),
		(h) => ProgressCircle(h, { label: "Storage", value: 0.8, max: 1 }),
	),
	meter: screen(
		(h) => Meter(h, { label: "Disk", value: 480, max: 500, valueText: "480 of 500 GB", advice: "Delete old recordings." }),
		(h) => MeterBreakdown(h, { label: "Storage", max: 50, unit: "GB", parts: [{ label: "Videos", value: 22 }, { label: "Photos", value: 8.5 }] }),
	),
	alert: screen(
		(h) => Callout(h, { tone: "danger", title: "Payment failed", href: "/billing", linkLabel: "Update payment" }, "The card was declined."),
		(h) => Callout(h, {}, "Only admins can change this."),
	),
	"empty-state": screen((h) => EmptyState(h, { title: "No connectors yet", hint: "Connected apps show here.", icon: "∅", actions: Button(h, { label: "Connect an app", onPress: noop }) })),
	dialog: screen(
		(h) => h.text.children("Projects"),
		(h) => Dialog(h, {
			open: true,
			title: "Rename project",
			description: "Everyone sees the new name.",
			onOpenChange: none,
			children: [TextField(h, { label: "Name", value: "Website", onChange: none })],
			footer: [Button(h, { label: "Cancel", onPress: noop }), Button(h, { label: "Save", tone: "accent", onPress: noop })],
		}),
	),
	"confirm-dialog": screen((h) => ConfirmDialog(h, { open: true, title: "Delete Website?", description: "This can't be undone.", confirmLabel: "Delete project", onCancel: noop, onConfirm: noop })),
	menu: padded((h) => Menu(h, { props: { label: "Options", entries } }), press("Options")),
	"context-menu": scene((h) => MenuScreen(h, {})),
	popover: screen(
		(h) => Button(h, { label: "Share", onPress: noop }),
		(h) => Popover(h, { id: "share", open: true, label: "Share", onOpenChange: none, children: [h.text.children("Anyone with the link can view.")] }),
	),
	glyphs: screen(row(
		(h) => GlyphView(h, { _tag: "Ring", color: "#5e6ad2", progress: 0.5, label: "In progress" }, 24),
		(h) => GlyphView(h, { _tag: "Bars", level: 2, label: "High" }, 24),
		(h) => GlyphView(h, { _tag: "Person", id: "ada", name: "Ada Lovelace", agent: false, presence: "away" }, 24),
		(h) => GlyphView(h, { _tag: "Swatch", color: "#e5484d" }, 24),
	)),
	combobox: padded((h) => Picker(h, { props: { name: "Status", options: [status("todo", "Todo", 0), status("doing", "In progress", 0.5), status("done", "Done", 1)], selected: "todo", empty: status("none", "No status", 0) } }), press("Status: Todo")),
	gallery: scene((h) => Gallery(h, { props: projects })),
	lightbox: scene((h) => Lightbox(h, { props: photos }), press("Hall, open full size")),
	"description-list": screen((h) => DescriptionList(h, {
		label: "Order",
		onCopy: none,
		items: [
			{ term: "Order", value: "#10482", copy: "10482" },
			{ term: "Total", value: "$1,284.00", hint: "Paid by card" },
			{ term: "Placed", value: "Nov 30, 2026" },
		],
	})),
	settings: screen((h) => SettingsBody(h, {
		title: "Notifications",
		lead: "Choose what reaches you.",
		children: [
			SettingsSection(h, { title: "Email", description: "Sent to ada@example.com", children: Switch(h, { checked: true, label: "Weekly digest", onToggle: none }) }),
			SettingsSaveBar(h, { state: "dirty", changes: 1, onSave: noop, onDiscard: noop }),
		],
	})),
	"setting-list": padded((h) => SettingList(h, { props: { label: "Email", items: settings } })),
	"date-picker": padded((h) => DatePicker(h, { props: { label: "Due date", value: "2026-12-09", today: "2026-12-07", locale: "en-US" } })),
	"time-picker": padded((h) => TimePicker(h, { props: { label: "Start", value: "09:30", locale: "en-US", step: 900 } })),
	"command-menu": padded((h) => CommandMenu(h, { props: { commands, trigger: "Search" } }), press("Search")),
	// the toaster's body is the app's; drawn here as one view
	toast: scene((h) => Toaster(h, { children: [Poster(h, {})], action: () => ({ label: "Undo", message: noop }) }) as never, press("Archive")),
	inbox: scene((h) => Inbox(h, { props: inbox })),
}
