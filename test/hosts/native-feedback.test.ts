import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play, Scene } from "effect/ui/testing"
import { Cause, Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"
import type { BadgeOptions as WebBadgeOptions } from "../../src/Badge.ts"
import type { CountBadgeOptions as WebCountBadgeOptions } from "../../src/CountBadge.ts"
import { Badge, type BadgeOptions } from "../../src/native/Badge.ts"
import { CountBadge, type CountBadgeOptions, CountOverlay } from "../../src/native/CountBadge.ts"
import type { SlaBadgeOptions as WebSlaBadgeOptions } from "../../src/SlaBadge.ts"
import type { SlaBadgeOptions } from "../../src/native/SlaBadge.ts"
import { Separator, type SeparatorOptions } from "../../src/native/Separator.ts"
import { StatusBadge, type StatusBadgeOptions } from "../../src/native/StatusBadge.ts"
import { mix, themeFor, themeSource } from "../../src/native/Theme.ts"
import type { SeparatorOptions as WebSeparatorOptions } from "../../src/Separator.ts"
import type { StatusBadge as WebStatusBadge } from "../../src/StatusBadge.ts"
import type { SkeletonGroupOptions as WebSkeletonGroupOptions, SkeletonListOptions as WebSkeletonListOptions, SkeletonOptions as WebSkeletonOptions } from "../../src/Skeleton.ts"
import type { ProgressCircleOptions as WebProgressCircleOptions, ProgressOptions as WebProgressOptions } from "../../src/Progress.ts"
import type { MeterBreakdownOptions as WebMeterBreakdownOptions, MeterOptions as WebMeterOptions } from "../../src/Meter.ts"
import type { CalloutOptions as WebCalloutOptions } from "../../src/Callout.ts"
import type { EmptyStateOptions as WebEmptyStateOptions } from "../../src/States.ts"
import type { AvatarOptions as WebAvatarOptions } from "../../src/Avatar.ts"
import type { ChipListOptions as WebChipListOptions, ChipOptions as WebChipOptions } from "../../src/Chip.ts"
import type { AccordionItemData, AccordionOptions as WebAccordionOptions, DisclosureOptions as WebDisclosureOptions } from "../../src/Accordion.ts"
import type { AccordionOptions, DisclosureOptions } from "../../src/native/Accordion.ts"
import type { ReviewItemOptions as WebReviewItemOptions, ReviewSummaryOptions as WebReviewSummaryOptions } from "../../src/ReviewSummary.ts"
import type { ReviewItemOptions, ReviewSummaryOptions } from "../../src/native/ReviewSummary.ts"
import type { PermissionList as WebPermissionList, PermissionRequestOptions as WebPermissionRequestOptions } from "../../src/PermissionSheet.ts"
import type { PermissionListOptions, PermissionRequestOptions } from "../../src/native/PermissionSheet.ts"
import type { DeliverableCardOptions as WebDeliverableCardOptions } from "../../src/Deliverable.ts"
import type { DeliverableCardOptions } from "../../src/native/Deliverable.ts"
import { Avatar, type AvatarOptions } from "../../src/native/Avatar.ts"
import { CitedText, SourceList, type SourceListOptions } from "../../src/native/Cite.ts"
import type { SourceList as WebSourceList } from "../../src/Cite.ts"
import { Stream, type StreamOptions } from "../../src/native/Stream.ts"
import type { StreamOptions as WebStreamOptions } from "../../src/Stream.ts"
import { BarList, type BarListOptions } from "../../src/native/BarList.ts"
import { ColorDot, type ColorDotOptions } from "../../src/native/ColorDot.ts"
import { Stepper, type StepperOptions } from "../../src/native/Stepper.ts"
import type { StepperOptions as WebStepperOptions } from "../../src/Stepper.ts"
import type { Step } from "../../src/Stepper.core.ts"
import type { BarListOptions as WebBarListOptions } from "../../src/BarList.ts"
import type { ColorDotOptions as WebColorDotOptions } from "../../src/ColorDot.ts"
import type { FactGridOptions as WebFactGridOptions } from "../../src/FactGrid.ts"
import { FactGrid, type FactGridOptions } from "../../src/native/FactGrid.ts"
import { FieldValue, type FieldValueOptions } from "../../src/native/Fields.ts"
import type { ValueView as WebValueView } from "../../src/Property.ts"
import { StatTile, type StatTileOptions } from "../../src/native/StatTile.ts"
import type { StatOptions as WebStatOptions } from "../../src/charts/Stat.ts"
import type { GlyphView } from "../../src/native/Glyph.ts"
import type { GlyphView as WebGlyphView } from "../../src/Glyph.ts"
import type { ProseProps } from "../../src/native/Prose.ts"
import type { ProseOptions as WebProseOptions } from "../../src/Prose.ts"
import { Chip, ChipList, type ChipListOptions, type ChipOptions } from "../../src/native/Chip.ts"
import { Button } from "../../src/native/Button.ts"
import { Callout, type CalloutOptions } from "../../src/native/Callout.ts"
import { EmptyState, type EmptyStateOptions } from "../../src/native/EmptyState.ts"
import { Meter, MeterBreakdown, type MeterBreakdownOptions, type MeterOptions } from "../../src/native/Meter.ts"
import { Progress, ProgressCircle, type ProgressCircleOptions, type ProgressOptions } from "../../src/native/Progress.ts"
import { Skeleton, SkeletonGroup, type SkeletonGroupOptions, SkeletonList, type SkeletonListOptions, type SkeletonOptions } from "../../src/native/Skeleton.ts"
import type { LoadMoreOptions as WebLoadMoreOptions, QueryViewOptions as WebQueryViewOptions } from "../../src/QueryView.ts"
import { LoadMore, type LoadMoreOptions, QueryView, type QueryViewOptions } from "../../src/native/QueryView.ts"
import { AvatarGroup } from "../../src/native/AvatarGroup.ts"
import { Activity } from "../../src/native/Activity.ts"
import { CopyButton } from "../../src/native/CopyButton.ts"
import type { FavoriteButtonOptions } from "../../src/native/FavoriteButton.ts"
import type { FavoriteButtonOptions as WebFavoriteButtonOptions } from "../../src/FavoriteButton.ts"
import type { SimilarListOptions } from "../../src/native/SimilarList.ts"
import type { SimilarListOptions as WebSimilarListOptions } from "../../src/SimilarList.ts"
import { role, run, styleOf, type Accepts, parity } from "./native.ts"

// Feedback and display pieces on a phone: what each says to a screen reader and that it draws in the
// theme's colors. The browser's own tests cover the same pieces there.

// ---- Parity with the browser's options -----------------------------------------------------------


// `style` is StyleX's; the browser's badge takes its words as children, the native one as `label`
parity<Accepts<Omit<BadgeOptions, "label">, Omit<WebBadgeOptions, "style">>>(true)
parity<Accepts<StatusBadgeOptions, Parameters<typeof WebStatusBadge>[1]>>(true)
parity<Accepts<SeparatorOptions, Omit<WebSeparatorOptions, "style">>>(true)
// a phone's star says its state in its name; a row opens on press, where a browser's is a link
parity<Accepts<Omit<FavoriteButtonOptions<never>, "onPress">, Omit<WebFavoriteButtonOptions, "labelled">>>(true)
parity<Accepts<Omit<SimilarListOptions<never>, "onOpen">, Omit<WebSimilarListOptions<never>, "headingLevel">>>(true)
parity<Accepts<CountBadgeOptions, Omit<WebCountBadgeOptions, "style">>>(true)
parity<Accepts<SlaBadgeOptions, WebSlaBadgeOptions>>(true)
// a skeleton's size is StyleX on the web; native takes `width` and `height`
parity<Accepts<SkeletonOptions, Omit<WebSkeletonOptions, "style">>>(true)
parity<Accepts<SkeletonGroupOptions, Omit<WebSkeletonGroupOptions, "style">>>(true)
parity<Accepts<SkeletonListOptions, Omit<WebSkeletonListOptions, "style">>>(true)
parity<Accepts<ProgressOptions, Omit<WebProgressOptions, "style">>>(true)
parity<Accepts<ProgressCircleOptions, Omit<WebProgressCircleOptions, "style">>>(true)
parity<Accepts<MeterOptions, Omit<WebMeterOptions, "style">>>(true)
parity<Accepts<MeterBreakdownOptions, Omit<WebMeterBreakdownOptions, "style">>>(true)
// a chip's `icon` is any content on either host, each its own kind
parity<Accepts<ChipOptions<never>, Omit<WebChipOptions<never>, "style" | "icon">>>(true)
// a panel's content is each host's own, and a phone has no heading levels
parity<Accepts<Omit<AccordionOptions<never, AccordionItemData>, "panel">, Omit<WebAccordionOptions<never, AccordionItemData>, "style" | "panel" | "headingLevel">>>(true)
parity<Accepts<Omit<DisclosureOptions<never>, "children">, Omit<WebDisclosureOptions<never, never>, "style" | "children">>>(true)
// a phone has no heading levels
parity<Accepts<ReviewSummaryOptions<never>, Omit<WebReviewSummaryOptions<never>, "style" | "headingLevel">>>(true)
parity<Accepts<ReviewItemOptions, Omit<WebReviewItemOptions, "headingLevel">>>(true)
parity<Accepts<PermissionListOptions<never>, Omit<Parameters<typeof WebPermissionList<never>>[1], "style">>>(true)
parity<Accepts<PermissionRequestOptions<never>, Omit<WebPermissionRequestOptions<never>, "style">>>(true)
parity<Accepts<DeliverableCardOptions<never>, Omit<WebDeliverableCardOptions<never>, "style">>>(true)
parity<Accepts<ChipListOptions, Omit<WebChipListOptions, "style">>>(true)
parity<Accepts<AvatarOptions, Omit<WebAvatarOptions, "style">>>(true)
parity<Accepts<CalloutOptions, Omit<WebCalloutOptions, "style">>>(true)
parity<Accepts<EmptyStateOptions<never>, Omit<WebEmptyStateOptions<never>, "style">>>(true)
// each state draws content of its own host: a phone's holds no bare text
parity<Accepts<Omit<QueryViewOptions<ReadonlyArray<string>, unknown, never>, "loading" | "empty" | "failure" | "ready">, Omit<WebQueryViewOptions<ReadonlyArray<string>, unknown, never>, "loading" | "empty" | "failure" | "ready">>>(true)
// a phone's fact is words, where the browser's may be any content; a phone sets the columns, not a tile's width in px
parity<Accepts<Omit<FactGridOptions, "facts">, Omit<WebFactGridOptions<never>, "style" | "facts" | "minWidth">>>(true)
// a row's icon and extra cells are a phone's own content, and a row has no link of its own on a phone
parity<Accepts<Omit<BarListOptions<never>, "items">, Omit<WebBarListOptions<never>, "style" | "items">>>(true)
parity<Accepts<ColorDotOptions, Omit<WebColorDotOptions, "style">>>(true)
// `controls` is the browser's aria-controls
parity<Accepts<LoadMoreOptions<never>, Omit<WebLoadMoreOptions<never>, "controls">>>(true)
// `href` is a browser link; a phone opens a screen from the row the tile sits in
parity<Accepts<StatTileOptions, Omit<WebStatOptions, "style" | "href">>>(true)
parity<Accepts<StreamOptions<never>, WebStreamOptions<never>>>(true)
// a step's content is a phone's own
parity<Accepts<StepperOptions<never, Step>, Omit<WebStepperOptions<never, Step>, "style" | "content">>>(true)
// `inApp` keeps a browser link in its tab; a phone opens every source in the app
parity<Accepts<SourceListOptions<never>, Omit<Parameters<typeof WebSourceList<never>>[1], "inApp">>>(true)
parity<Accepts<FieldValueOptions, Parameters<typeof WebValueView<never>>[1]>>(true)
// a glyph and its size, after each host's own builder
type GlyphArgs<F extends (...args: never) => unknown> = { readonly glyph: Parameters<F>[1]; readonly size: Parameters<F>[2] }
parity<Accepts<GlyphArgs<typeof GlyphView<never>>, GlyphArgs<typeof WebGlyphView<never>>>>(true)
// the browser's Markdown takes its views and StyleX; a phone draws its own, and a reply's size and caret
parity<Accepts<ProseProps, Omit<WebProseOptions<never>, "views" | "style"> & { readonly text: string }>>(true)

// ---- A screen that draws one piece -----------------------------------------------------------------

const citations = [
	{ id: "c1", label: "1", title: "Q3 forecast", source: "Drive", snippet: "Revenue up 12%." },
	{ id: "c2", label: "2", title: "Old pricing", source: "Wiki", unavailable: true },
]

const Message = UiSchema.TaggedEnum({ Removed: {}, Toggled: {} })
type Message = typeof Message.Type

const draws = {
	badge: (h: Native.H<Message>) => Badge(h, { label: "Paid", tone: "success", dot: true, testID: "badge" }),
	solid: (h: Native.H<Message>) => Badge(h, { label: "Beta", emphasis: "solid", testID: "badge" }),
	status: (h: Native.H<Message>) => StatusBadge(h, { label: "Running", tone: "success", testID: "status" }),
	line: (h: Native.H<Message>) => Separator(h, { testID: "line" }),
	or: (h: Native.H<Message>) => Separator(h, { label: "New", tone: "accent", testID: "line" }),
	count: (h: Native.H<Message>) => CountBadge(h, { count: 120, noun: "notification", testID: "count" }),
	zero: (h: Native.H<Message>) => CountBadge(h, { count: 0, testID: "count" }),
	dot: (h: Native.H<Message>) => CountOverlay(h, { dot: true, label: "New activity", testID: "count" }, h.text.children("Bell")),
	skeleton: (h: Native.H<Message>) =>
		SkeletonGroup(h, { label: "Loading issues", testID: "group" }).children(Skeleton(h, { shape: "circle" }), Skeleton(h, { text: "base", lines: 3, testID: "lines" })),
	skeletonList: (h: Native.H<Message>) => SkeletonList(h, { label: "Loading members", shape: "rows", count: 4, testID: "group" }),
	progress: (h: Native.H<Message>) => Progress(h, { label: "Uploading", value: 62, tone: "success", testID: "bar" }),
	unknown: (h: Native.H<Message>) => Progress(h, { label: "Uploading", value: null, testID: "bar" }),
	meter: (h: Native.H<Message>) => Meter(h, { label: "Disk", value: 480, max: 500, valueText: "480 of 500 GB", advice: "Delete old recordings.", testID: "meter" }),
	battery: (h: Native.H<Message>) => Meter(h, { label: "Battery", value: 50, low: true, testID: "meter" }),
	breakdown: (h: Native.H<Message>) =>
		MeterBreakdown(h, { label: "Storage", max: 50, unit: "GB", parts: [{ label: "Videos", value: 22 }, { label: "Photos", value: 8.5 }], testID: "meter" }),
	callout: (h: Native.H<Message>) => Callout(h, { tone: "danger", title: "Payment failed", href: "/billing", linkLabel: "Update payment", testID: "callout" }, "The card was declined."),
	note: (h: Native.H<Message>) => Callout(h, {}, "Only admins can change this."),
	drawn: (h: Native.H<Message>) => EmptyState(h, { art: "tray", title: "You're all caught up" }),
	empty: (h: Native.H<Message>) =>
		EmptyState(h, { title: "No connectors yet", hint: "Connected apps show here.", icon: "∅", headingLevel: 2, actions: Button(h, { label: "Connect an app" }) }),
	avatar: (h: Native.H<Message>) => Avatar(h, { id: "ada", name: "Ada Lovelace", image: "https://example.com/ada.jpg", presence: "away", testID: "avatar" }),
	agent: (h: Native.H<Message>) => Avatar(h, { id: "bot", name: "Triage agent", agent: true, size: "lg", testID: "avatar" }),
	chips: (h: Native.H<Message>) =>
		ChipList(h, { label: "Filters" }, [
			Chip(h, { label: "Status: Open", onRemove: Message.Removed() }),
			Chip(h, { label: "Remote", selected: true, onPress: Message.Toggled() }),
		]),
	ring: (h: Native.H<Message>) => ProgressCircle(h, { label: "Storage", value: 0.8, max: 1, testID: "ring" }),
	cited: (h: Native.H<Message>) =>
		h.view.children(
			CitedText(h, { text: "Up 12% [1], see [3] and [2].", citations, onOpen: () => Message.Toggled() }),
			SourceList(h, { citations, onOpen: () => Message.Removed() }),
		),
	waiting: (h: Native.H<Message>) => Stream(h, { status: "waiting", text: "", onStop: Message.Removed() }),
	writing: (h: Native.H<Message>) => Stream(h, { status: "streaming", text: "The cookie is set for", onStop: Message.Removed() }),
	failed: (h: Native.H<Message>) => Stream(h, { status: "failed", text: "Checking", failure: "the logs timed out", onRetry: Message.Toggled() }),
	bars: (h: Native.H<Message>) =>
		BarList(h, { label: "Top pages", share: true, locale: "en-US", onSelect: () => Message.Toggled(), items: [{ id: "b", label: "/pricing", value: 25 }, { id: "a", label: "/", value: 75 }] }),
	steps: (h: Native.H<Message>) =>
		Stepper(h, { steps: [{ id: "a", title: "Account" }, { id: "b", title: "Import", description: "3 rows have no email." }, { id: "c", title: "Invite", optional: true }], current: "c", errors: ["b"], onCurrentChange: () => Message.Removed() }),
	dots: (h: Native.H<Message>) => h.view.children(ColorDot(h, { color: "#2563eb", label: "Work calendar" }), ColorDot(h, { color: "#16a34a", shape: "ring" })),
	facts: (h: Native.H<Message>) =>
		FactGrid(h, { label: "Account", facts: [{ label: "Plan", value: "Business", hint: "Renews 1 March" }, { label: "Seats", value: "48 of 50", tone: "warning" }] }),
	stat: (h: Native.H<Message>) =>
		h.view.children(
			StatTile(h, { label: "Revenue", value: 48210, format: { style: "currency", currency: "USD" }, change: { value: 0.084, period: "vs October" }, locale: "en-US" }),
			StatTile(h, { label: "Churn", value: null, loading: true }),
		),
	relation: (h: Native.H<Message>) =>
		h.view.prop("testID", "relation").style({ width: 120 }).children(FieldValue(h, { property: { key: "parent", label: "Parent", kind: "relation", options: [{ value: "w47", label: "WEB-47 Card form loses focus after a validation error" }] }, value: ["w47"] })),
	dense: (h: Native.H<Message>) =>
		FieldValue(h, { property: { key: "status", label: "Status", kind: "select", options: [{ value: "doing", label: "In progress", tone: "blue" }] }, value: "doing", iconOnly: true }),
	fields: (h: Native.H<Message>) =>
		h.view.children(
			FieldValue(h, { property: { key: "status", label: "Status", kind: "select", options: [{ value: "doing", label: "In progress", tone: "blue" }] }, value: "doing" }),
			FieldValue(h, { property: { key: "labels", label: "Labels", kind: "multiSelect" }, value: ["a", "b", "c", "d", "e"] }),
			FieldValue(h, { property: { key: "score", label: "Score", kind: "rating" }, value: 4 }),
			FieldValue(h, { property: { key: "files", label: "Files", kind: "attachment" }, value: ["https://x.dev/contract.pdf"] }),
			FieldValue(h, { property: { key: "owner", label: "Owner", kind: "person" }, value: undefined, labelEmpty: true }),
		),
} as const

type Draw = keyof typeof draws

const Harness = Native.component({
	name: "Harness",
	props: Schema.Struct({ draw: Schema.String }),
	model: Schema.Struct({ removed: Schema.Number, toggled: Schema.Number }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ removed: 0, toggled: 0 }),
	update: {
		Removed: ($) => $.evolve({ removed: (n) => n + 1 }),
		Toggled: ($) => $.evolve({ toggled: (n) => n + 1 }),
	},
	view: (h, model) => h.view.children(h.text.children(`Removed ${model.removed}, toggled ${model.toggled}`), draws[h.props.draw as Draw](h)),
})

const start = (draw: Draw) => Scene.start(Harness, { draw })

const light = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} })
const dark = themeFor({ name: "default", scheme: "dark", reduceMotion: false, fonts: {} })
const goDark = (s: ReturnType<typeof start>) => s.shared(themeSource.provider, { name: "default", scheme: "dark", reduceMotion: false, fonts: {} })

describe("native feedback pieces", () => {
	it("Badge: one stop that reads its words, washed in its tone", () => {
		const s = start("badge")
		const badge = s.get(Locator.testId("badge"))
		expect(styleOf(badge).accessibilityLabel).toBe("Paid")
		expect(styleOf(badge).backgroundColor).toBe(mix(light.color.success, light.color.panel, 0.1))
		s.expect(Locator.text("Paid")).toExist()
		goDark(s)
		expect(styleOf(s.get(Locator.testId("badge"))).backgroundColor).toBe(mix(dark.color.success, dark.color.panel, 0.1))

		const solid = start("solid")
		expect(styleOf(solid.get(Locator.testId("badge"))).backgroundColor).toBe(light.color.fg)
	})

	it("StatusBadge: a neutral pill whose dot carries the tone", () => {
		const s = start("status")
		const pill = s.get(Locator.testId("status"))
		expect(styleOf(pill).accessibilityLabel).toBe("Running")
		expect(styleOf(pill).borderColor).toBe(light.color.line)
		s.expect(Locator.text("Running")).toExist()
	})

	it("Separator: a bare line is skipped by a screen reader; words on it are read", () => {
		const s = start("line")
		expect(styleOf(s.get(Locator.testId("line"))).importantForAccessibility).toBe("no")
		const words = start("or")
		const line = words.get(role("separator", { name: "New" }))
		expect(styleOf(line).accessible).toBe(true)
		words.expect(Locator.text("New")).toExist()
	})

	it("CountBadge: shows 99+ and says more than 99; nothing at 0; a dot says what it means", () => {
		const s = start("count")
		s.expect(Locator.text("99+")).toExist()
		expect(styleOf(s.get(Locator.testId("count"))).accessibilityLabel).toBe("More than 99 notifications")
		expect(styleOf(s.get(Locator.testId("count"))).backgroundColor).toBe(light.color.accent)
		start("zero").expect(Locator.testId("count")).toBeAbsent()
		const dot = start("dot")
		expect(styleOf(dot.get(Locator.testId("count"))).accessibilityLabel).toBe("New activity")
		expect(styleOf(dot.get(Locator.testId("count"))).position).toBe("absolute")
	})

	it("Skeleton: one busy stop named by what's loading; its shapes are hidden and the last line stops short", () => {
		const s = start("skeleton")
		const group = styleOf(s.get(Locator.testId("group")))
		expect(group.accessibilityLabel).toBe("Loading issues")
		expect(group.accessibilityState).toEqual({ busy: true })
		const lines = s.get(Locator.testId("lines"))
		expect(styleOf(lines).importantForAccessibility).toBe("no-hide-descendants")
		expect(lines.children?.length).toBe(3)
		expect(styleOf(lines.children!.at(-1) as never).width).toBe("62%")
		const list = start("skeletonList")
		expect(list.get(Locator.testId("group")).children?.length).toBe(4)
	})

	it("Progress: a progress bar that reads its label and value, filled to the value; unknown has no value", () => {
		const s = start("progress")
		const bar = styleOf(s.get(role("progressbar", { name: "Uploading" })))
		expect(bar.accessibilityValue).toEqual({ min: 0, max: 100, now: 62, text: "62%" })
		s.expect(Locator.text("62%")).toExist()
		const unknown = start("unknown")
		expect(styleOf(unknown.get(role("progressbar"))).accessibilityValue).toEqual({})
		expect(styleOf(unknown.get(role("progressbar"))).accessibilityState).toEqual({ busy: true })
		unknown.expect(Locator.text("62%")).toBeAbsent()
	})

	it("Meter: turns red near full and says so; with low, warns as it falls", () => {
		const s = start("meter")
		const meter = styleOf(s.get(role("meter", { name: "Disk" })))
		expect(meter.accessibilityValue).toEqual({ min: 0, max: 500, now: 480, text: "480 of 500 GB, almost full" })
		s.expect(Locator.text("Almost full. Delete old recordings.")).toExist()
		const battery = start("battery")
		expect(styleOf(battery.get(role("meter"))).accessibilityValue).toMatchObject({ text: "50%" })
		const parts = start("breakdown")
		const split = styleOf(parts.get(role("meter", { name: "Storage" })))
		expect(split.accessibilityValue).toMatchObject({ text: "30.5 of 50 GB" })
		expect(split.accessibilityHint).toBe("Videos 22 GB, Photos 8.5 GB, Free 19.5 GB")
	})

	it("Callout: a danger callout is an alert with a link; a neutral one is a quiet status", () => {
		const s = start("callout")
		const alert = s.get(role("alert"))
		expect(styleOf(alert).accessibilityLiveRegion).toBe("assertive")
		expect(styleOf(alert).borderColor).toBe(mix(light.color.danger, light.color.line, 0.35))
		s.expect(Locator.text("Payment failed")).toExist().expect(Locator.text("The card was declined.")).toExist()
		s.expect(role("link", { name: "Update payment" })).toExist()
		const note = start("note")
		note.expect(role("status")).toExist().expect(role("alert")).toBeAbsent()
	})

	it("EmptyState: a heading, why, and the one thing to do; the icon is not read", () => {
		const s = start("empty")
		s.expect(role("heading", { name: "No connectors yet" })).toExist()
		s.expect(Locator.text("Connected apps show here.")).toExist()
		s.expect(role("button", { name: "Connect an app" })).toExist()
		expect(styleOf(s.get(Locator.text("∅"))).importantForAccessibility).toBe("no")
	})

	it("EmptyState: the kit's drawing over the title, hidden from screen readers", () => {
		const s = start("drawn")
		s.expect(Locator.tag("svgIcon")).toExist()
		s.expect(Locator.tag("svgPath")).toExist()
		s.expect(Locator.text("You're all caught up")).toExist()
	})

	it("Avatar: one image named with presence; initials under the picture; an agent shows its mark", () => {
		const s = start("avatar")
		s.expect(role("img", { name: "Ada Lovelace, away" })).toExist()
		s.expect(Locator.text("AL")).toExist()
		// a circle of a fixed size: the initials keep theirs at any text size
		expect(styleOf(s.get(Locator.text("AL"))).allowFontScaling).toBe(false)
		expect(styleOf(s.get(Locator.tag("avatarImage"))).source).toEqual([{ uri: "https://example.com/ada.jpg" }])
		start("agent").expect(role("img", { name: "Triage agent" })).toExist().expect(Locator.tag("svgIcon")).toExist()
	})

	it("Chip: a named list; × removes, and a selected toggle says so and sends its press", () => {
		const s = start("chips")
		s.expect(role("list", { name: "Filters" })).toExist()
		s.fire(role("button", { name: "Remove Status: Open" }), "press", { x: 0, y: 0 })
		s.expect(Locator.text("Removed 1, toggled 0")).toExist()
		const remote = role("button", { name: "Remote" })
		expect(styleOf(s.get(remote)).accessibilityState).toEqual({ selected: true })
		expect(styleOf(s.get(remote)).height).toBeGreaterThanOrEqual(44)
		// as tall as a touch target, and wider still however short its words: a pill, not a circle
		expect(Number(styleOf(s.get(remote)).minWidth)).toBeGreaterThan(Number(styleOf(s.get(remote)).height))
		s.fire(remote, "press", { x: 0, y: 0 })
		s.expect(Locator.text("Removed 1, toggled 1")).toExist()
	})

	it("ProgressCircle: a named ring with its value inside, a track and an arc", () => {
		const s = start("ring")
		expect(styleOf(s.get(role("progressbar", { name: "Storage" }))).accessibilityValue).toEqual({ min: 0, max: 1, now: 0.8, text: "80%" })
		s.expect(Locator.text("80%")).toExist()
		s.expect(Locator.tag("svgIcon")).toHaveCount(2)
	})
})

// ---- A query's states -------------------------------------------------------------------------------

describe("query view", () => {
	const State = Schema.Literals(["loading", "offline", "unknown", "empty", "ready"])
	const Msg = UiSchema.TaggedEnum({ Retried: {}, More: {} })
	const resultOf = (state: typeof State.Type): AsyncResult.AsyncResult<ReadonlyArray<string>, { readonly _tag: string }> =>
		state === "loading"
			? AsyncResult.initial(true)
			: state === "offline"
				? AsyncResult.failure(Cause.fail({ _tag: "Offline" }))
				: state === "unknown"
					? AsyncResult.failure(Cause.fail({ _tag: "Boom" }))
					: AsyncResult.success(state === "empty" ? [] : ["Acme renewal", "Globex pilot"])
	const Deals = Native.component({
		name: "Deals",
		props: Schema.Struct({ state: State, more: Schema.Boolean }),
		model: Schema.Struct({ retried: Schema.Number, more: Schema.Number }),
		message: Msg,
	}).make({
		init: () => ({ retried: 0, more: 0 }),
		update: { Retried: ($) => $.evolve({ retried: (n) => n + 1 }), More: ($) => $.evolve({ more: (n) => n + 1 }) },
		view: (h, model) =>
			h.view.children(
				QueryView(h, resultOf(h.props.state), {
					label: "Loading deals",
					retry: Msg.Retried(),
					copy: { Offline: { sentence: "You're offline.", nextStep: "Deals load when you're back online." } },
					isEmpty: (deals) => deals.length === 0,
					empty: () => EmptyState(h, { title: "No deals yet" }),
					ready: (deals) => h.view.children(...deals.map((d) => h.text.key(d).children(d)), LoadMore(h, { hasMore: h.props.more, onMore: Msg.More() })),
				}),
				h.text.children(`retried ${model.retried}, more ${model.more}`),
			),
	})
	const at = (state: typeof State.Type, more = false) => Play.make(Deals, { state, more })

	it("shows rows of placeholders while nothing has arrived, named for a screen reader", () =>
		run(Effect.gen(function* () {
			const play = yield* at("loading")
			yield* play.expect(Locator.make("loading label", (root) => Locator.elements(root).filter((n) => n.props?.["accessibilityLabel"] === "Loading deals"))).toExist()
			yield* play.expect(Locator.text("No deals yet")).toBeAbsent()
		})))

	it("says what failed in the app's words, and Try again asks for it", () =>
		run(Effect.gen(function* () {
			const play = yield* at("offline")
			yield* play.expect(Locator.text("You're offline.")).toExist()
			yield* play.expect(Locator.text("Deals load when you're back online.")).toExist()
			yield* play.expect(role("alert")).toExist()
			yield* play.fire(role("button", { name: "Try again" }), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.text("retried 1, more 0")).toExist()
		})))

	it("falls back to plain words for a failure the app has none for", () =>
		run(Effect.gen(function* () {
			const play = yield* at("unknown")
			yield* play.expect(Locator.text("Couldn't load this.")).toExist()
		})))

	it("shows the empty state for nothing, and the rows with a way to load more", () =>
		run(Effect.gen(function* () {
			const empty = yield* at("empty")
			yield* empty.expect(Locator.text("No deals yet")).toExist()
			const ready = yield* at("ready", true)
			yield* ready.expect(Locator.text("Globex pilot")).toExist()
			yield* ready.fire(role("button", { name: "Load more" }), "press", { x: 0, y: 0 })
			yield* ready.expect(Locator.text("retried 0, more 1")).toExist()
		})))
})

// ---- Avatar group ---------------------------------------------------------------------------------

describe("avatar group", () => {
	const people = ["Ada Lovelace", "Grace Hopper", "Alan Turing", "Katherine Johnson", "Edsger Dijkstra", "Barbara Liskov"].map((name, i) => ({
		id: `p${i}`,
		name,
		...(i === 0 ? { presence: "active" as const } : {}),
	}))

	it("shows the first faces and a +N that opens everyone in a sheet", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(AvatarGroup, { label: "In this doc", people })
			yield* play.expect(Locator.make("group", (root) => Locator.elements(root).filter((n) => n.props?.["accessibilityLabel"] === "In this doc: 6 people"))).toExist()
			// three faces and the +3, four tiles
			yield* play.expect(Locator.text("+3")).toExist()
			yield* play.expect(Locator.text("Barbara Liskov")).toBeAbsent()
			yield* play.fire(role("button", { name: "+3, show all 6 people" }), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.text("Barbara Liskov")).toExist()
			yield* play.expect(Locator.text("online")).toExist()
		})))

	it("a static +N only counts", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(AvatarGroup, { label: "Reviewers", people, max: 2, static: true })
			yield* play.expect(Locator.text("+5")).toExist()
			yield* play.expect(role("button", { name: "+5, show all 6 people" })).toBeAbsent()
		})))

	it("everyone fits: no +N", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(AvatarGroup, { label: "Pair", people: people.slice(0, 2) })
			yield* play.expect(Locator.text("+1", { exact: false })).toBeAbsent()
		})))
})

describe("copy button", () => {
	const copied: Array<string> = []
	// the phone's own Clipboard module, as the device has it
	const device = (setString: (text: string) => void) =>
		Layer.succeed(Native.Device, { os: "ios", on: () => () => {}, module: (name: string) => (name === "Clipboard" ? { setString } : undefined), blur: () => {}, color: (c: unknown) => c } as Native.Device)
	const works = device((text) => copied.push(text))
	const refuses = device(() => { throw new Error("denied") })
	const props = { value: "sk_live_4eC3", label: "Copy", accessibleName: "Copy API key" }

	it("copies, then says so for a moment", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(CopyButton, props)
			yield* play.fire(role("button", { name: "Copy API key" }), "press", { x: 0, y: 0 })
			yield* play.expect(role("button", { name: "Copied" })).toExist()
			expect(copied).toEqual(["sk_live_4eC3"])
			yield* TestClock.adjust("2 seconds")
			yield* play.expect(role("button", { name: "Copy API key" })).toExist()
		}).pipe(Effect.provide(Layer.merge(TestClock.layer(), works)))))

	it("says when the clipboard refuses", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(CopyButton, props)
			yield* play.fire(role("button", { name: "Copy API key" }), "press", { x: 0, y: 0 })
			yield* play.expect(role("alert", { name: "Couldn't copy. Select the text and copy it." })).toExist()
			yield* play.expect(role("button", { name: "Copy API key" })).toExist()
		}).pipe(Effect.provide(refuses))))
})

describe("facts and fields", () => {
	it("FactGrid: a list of tiles, each one label and value to a screen reader", () => {
		const s = start("facts")
		expect(s.get(role("list", { name: "Account" }))).toBeDefined()
		const tiles = Locator.elements(s.root).filter((n) => n.props?.["accessible"] === true).map((n) => n.props?.["accessibilityLabel"])
		expect(tiles).toEqual(["Plan: Business, Renews 1 March", "Seats: 48 of 50"])
	})

	it("FieldValue: a choice as its label, chips up to +N, stars, a file by extension, and empty words", () => {
		const dense = start("dense")
		// dense: the tone's dot stands for the choice, still named
		expect(Locator.textOf(dense.root)).not.toContain("In progress")
		expect(dense.get(Locator.make("named", (root) => Locator.elements(root).filter((n) => n.props?.["accessibilityLabel"] === "In progress")))).toBeDefined()
		const s = start("fields")
		const words = Locator.textOf(s.root)
		expect(words).toContain("In progress")
		expect(words).toContain("+2")
		expect(words).toContain("PDF")
		expect(words).toContain("contract.pdf")
		expect(words).toContain("No owner")
		expect(s.get(role("img", { name: "4 of 5" }))).toBeDefined()
	})

	it("keeps a long relation chip inside its cell", () => {
		const s = start("relation")
		// the chips' row is no wider than its cell, so a chip's words cut short inside it
		const row = Locator.elements(s.root).find((n) => n.props?.["flexWrap"] === "wrap")
		expect(row?.props?.["maxWidth"]).toBe("100%")
	})

	it("draws a stat with the browser's options: a change against a named period, and a loading tile", () => {
		const s = start("stat")
		const words = Locator.textOf(s.root)
		expect(words).toContain("$48.2K")
		expect(words).toContain("+8.4%")
		expect(words).toContain("vs October")
		expect(s.get(Locator.make("loading", (root) => Locator.elements(root).filter((n) => n.props?.["accessibilityLabel"] === "Churn, loading")))).toBeDefined()
	})
})

describe("activity feed", () => {
	const scout = { id: "scout", name: "Scout", kind: "agent" as const }
	// six quick changes by one agent, then one by a person a day later
	const entries = [
		...Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, actor: scout, action: `set field ${i + 1}`, at: `2026-03-13T10:0${i}:00Z` })),
		{ id: "g", actor: { id: "grace", name: "Grace Hopper", kind: "person" as const }, action: "edited the summary", at: "2026-03-14T14:40:00Z", restore: "Restore" },
	]

	it("folds a long run, reveals it, pages earlier entries, and asks to restore", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Activity, { label: "Activity", entries, now: "2026-03-14T16:00:00Z", timeZone: "UTC", locale: "en-US" })
			yield* play.expect(Locator.text("Today")).toExist()
			yield* play.expect(Locator.text("Yesterday")).toExist()
			yield* play.expect(Locator.text("set field 4", { exact: false })).toBeAbsent()
			yield* play.fire(role("button", { name: "Show 3 more changes by Scout" }), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.text("set field 6", { exact: false })).toExist()
			yield* play.fire(role("button", { name: "Restore" }), "press", { x: 0, y: 0 })
			expect(play.root.emitted).toEqual([{ _tag: "RequestedRestore", entry: "g" }])
		})))

	it("shows the newest page first, and earlier entries on request", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Activity, { label: "Activity", entries, shown: 2, presentation: "compact", locale: "en-US", timeZone: "UTC" })
			yield* play.expect(Locator.text("set field 4", { exact: false })).toBeAbsent()
			yield* play.fire(role("button", { name: "Show 2 earlier · 5 more" }), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.text("set field 4", { exact: false })).toExist()
		})))
})

describe("citations and streaming text", () => {
	it("CitedText: a marker names its source and opens it; one that names none stays text", () => {
		const s = start("cited")
		expect(Locator.textOf(s.root)).toContain("[3]")
		s.fire(role("link", { name: "Source 1: Q3 forecast (Drive)" }), "press", { x: 0, y: 0 })
		s.expect(Locator.text("Removed 0, toggled 1")).toExist()
		// a source that's gone can't be opened, from the text or the list
		s.expect(role("link", { name: /Old pricing/ })).toBeAbsent()
		s.fire(role("link", { name: "1, Drive, Q3 forecast. Revenue up 12%." }), "press", { x: 0, y: 0 })
		s.expect(Locator.text("Removed 1, toggled 1")).toExist()
		s.expect(Locator.text("Wiki · No longer available")).toExist()
	})

	it("Stream: thinking before words, Stop while it runs, and a failure said once with Retry", () => {
		const waiting = start("waiting")
		waiting.expect(Locator.text("Thinking…")).toExist()
		waiting.fire(role("button", { name: "Stop" }), "press", { x: 0, y: 0 })
		waiting.expect(Locator.text("Removed 1, toggled 0")).toExist()
		const failed = start("failed")
		failed.expect(role("alert", { name: "Failed: the logs timed out" })).toExist()
		failed.expect(role("button", { name: "Stop" })).toBeAbsent()
		failed.fire(role("button", { name: "Retry" }), "press", { x: 0, y: 0 })
		failed.expect(Locator.text("Removed 0, toggled 1")).toExist()
	})
})

describe("bar list, stepper and color dot", () => {
	it("BarList: largest first, each row its label, value and share, and a press selects it", () => {
		const s = start("bars")
		const rows = Locator.elements(s.root).filter((n) => n.props?.["accessible"] === true).map((n) => n.props?.["accessibilityLabel"])
		expect(rows).toEqual(["/: 75, 75%", "/pricing: 25, 25%"])
		s.fire(role("button", { name: "/pricing: 25, 25%" }), "press", { x: 0, y: 0 })
		s.expect(Locator.text("Removed 0, toggled 1")).toExist()
	})

	it("Stepper: each step says where it stands; reached ones go back, upcoming ones don't", () => {
		const s = start("steps")
		s.fire(role("button", { name: "Step 1 of 3: Account, completed" }), "press", { x: 0, y: 0 })
		s.expect(Locator.text("Removed 1, toggled 0")).toExist()
		s.expect(role("button", { name: "Step 2 of 3: Import, 3 rows have no email., needs attention" })).toExist()
		s.expect(role("button", { name: /Step 3 of 3/ })).toBeAbsent()
		s.expect(Locator.text("Step 3 of 3")).toExist()
	})

	it("ColorDot: named when it has a label, hidden otherwise", () => {
		const s = start("dots")
		s.expect(role("img", { name: "Work calendar" })).toExist()
		expect(Locator.elements(s.root).filter((n) => n.props?.["accessibilityElementsHidden"] === true && n.props?.["role"] === undefined).length).toBeGreaterThan(0)
	})
})
