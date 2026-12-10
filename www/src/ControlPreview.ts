import type { View } from "effect/ui"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Button, buttonStyle } from "../../src/Button.ts"
import { Callout } from "../../src/Callout.ts"
import { CopyButton } from "../../src/CopyButton.ts"
import { Table } from "../../src/Table.ts"
import { FormField, Input, Select, Textarea } from "../../src/FormControls.ts"
import { type Glyph, GlyphView } from "../../src/Glyph.ts"
import { PageHeader } from "../../src/PageHeader.ts"
import { Combobox } from "../../src/Picker.ts"
import { Popover, PopoverTrigger } from "../../src/Popover.ts"
import { StatusBadge } from "../../src/StatusBadge.ts"
import * as stylex from "@stylexjs/stylex"
import { EmptyState } from "../../src/States.ts"
import { sx } from "../../src/Sx.ts"
import { preview } from "./previewLayout.ts"
import { choice, color, corner, elevation, font, leading, priority, space, status, family, tracking } from "../../src/tokens.stylex.ts"

// The Themes preview: the theme's tokens as swatches and a type ramp, so the theme dots above it
// show what changes.
const tokenStyles = stylex.create({
	board: {
		display: "grid",
		gap: space.xl,
		width: "min(100%, 34rem)",
		padding: space.xl,
		boxSizing: "border-box",
		borderRadius: corner.modal,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: family.sans,
	},
	group: { display: "grid", gap: space.md },
	groupTitle: { margin: 0, fontSize: font.xs, fontWeight: 500, color: color.muted },
	swatches: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(4.5rem, 1fr))", gap: space.md },
	swatch: { display: "grid", gap: space.xs, justifyItems: "start", minWidth: 0 },
	chip: {
		width: "100%",
		height: 32,
		borderRadius: corner.control,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.lineStrong,
	},
	name: { fontFamily: family.mono, fontSize: font.xs, color: color.muted },
	ramp: { display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: space.lg, color: color.fg },
	xxl: { fontSize: font.xxl, fontWeight: 600, letterSpacing: tracking.display },
	xl: { fontSize: font.xl, fontWeight: 600 },
	lg: { fontSize: font.lg, fontWeight: 500 },
	base: { fontSize: font.base },
	sm: { fontSize: font.sm, color: color.muted },
	app: { backgroundColor: color.app },
	panel: { backgroundColor: color.panel },
	raised: { backgroundColor: color.raised },
	selected: { backgroundColor: color.selected },
	fg: { backgroundColor: color.fg },
	muted: { backgroundColor: color.muted },
	accent: { backgroundColor: color.accent },
	info: { backgroundColor: color.info },
	success: { backgroundColor: color.success },
	warning: { backgroundColor: color.warning },
	danger: { backgroundColor: color.danger },
	agent: { backgroundColor: color.agent },
	// Popover and Combobox: the trigger, then the surface it opens, drawn in place
	overlayStage: { display: "grid", justifyItems: "center", gap: space.md, width: "100%" },
	surface: {
		boxSizing: "border-box",
		padding: space.xs,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		textAlign: "start",
		pointerEvents: "none",
		userSelect: "none",
	},
	share: { display: "grid", gap: space.sm, width: "min(100%, 18rem)", padding: space.md, boxSizing: "border-box" },
	shareTitle: { margin: 0, fontSize: font.base, fontWeight: 600 },
	shareText: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: leading.body },
	shareRow: { display: "flex", alignItems: "center", gap: space.sm, marginTop: space.xs },
	shareLink: {
		flexGrow: 1,
		minWidth: 0,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		fontFamily: family.mono,
		fontSize: font.xs,
		color: color.muted,
	},
	list: { width: "min(100%, 15rem)" },
	listFilter: {
		paddingInline: space.md,
		paddingBlock: space.sm,
		marginBottom: space.xs,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		fontSize: font.sm,
		color: color.faint,
	},
	option: { display: "flex", alignItems: "center", gap: space.md, height: 32, paddingInline: space.md, borderRadius: corner.control, fontSize: font.sm },
	optionActive: { backgroundColor: color.selected },
	optionLabel: { flexGrow: 1 },
	check: { color: color.muted },
})

/** What the share popover holds; the preview also draws it open in place while it's closed. */
const ShareContent = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(tokenStyles.share)).children(
		h.p.attrs(sx(tokenStyles.shareTitle)).children("Share this report"),
		h.p.attrs(sx(tokenStyles.shareText)).children("Anyone in the workspace with the link can view it."),
		h.div.attrs(sx(tokenStyles.shareRow)).children(
			h.span.attrs(sx(tokenStyles.shareLink)).children("acme.app/r/weekly-ops"),
			Button(h, { size: "sm" }).children("Copy link"),
		),
	)

const tokenGroups = [
	["Surfaces", ["app", "panel", "raised", "selected"]],
	["Text and accent", ["fg", "muted", "accent"]],
	["Roles", ["info", "success", "warning", "danger", "agent"]],
] as const

const Message = UiSchema.TaggedEnum({
	PopoverChanged: { open: Schema.Boolean },
	PickedStatus: { value: Schema.String },
})
const statuses = [
	{ value: "todo", label: "To do", glyph: { _tag: "Ring" as const, color: color.muted, progress: 0, label: "To do" } },
	{
		value: "doing",
		label: "In progress",
		glyph: { _tag: "Ring" as const, color: color.caution, progress: 0.5, label: "In progress" },
	},
	{
		value: "done",
		label: "Done",
		glyph: { _tag: "Ring" as const, color: color.done, progress: 1, mark: "check" as const, label: "Done" },
	},
] as const
/** A StyleX variable group's tokens by name, without its internal keys. */
const tokensOf = (group: object): Readonly<Record<string, string>> =>
	Object.fromEntries(Object.entries(group).filter((entry): entry is [string, string] => typeof entry[1] === "string" && !entry[0].startsWith("__")))

// The Glyphs preview: status, priority, labels and people, one kind to a row.
const glyphRows: ReadonlyArray<ReadonlyArray<{ readonly glyph: Glyph; readonly label: string }>> = [
	statuses,
	[
		{ glyph: { _tag: "Bars", level: 3, alert: true, label: "Urgent" }, label: "Urgent" },
		{ glyph: { _tag: "Bars", level: 3, label: "High" }, label: "High" },
		{ glyph: { _tag: "Bars", level: 2, label: "Medium" }, label: "Medium" },
		{ glyph: { _tag: "Bars", level: 1, label: "Low" }, label: "Low" },
	],
	[
		{ glyph: { _tag: "Swatch", color: color.danger }, label: "Bug" },
		{ glyph: { _tag: "Swatch", color: color.info }, label: "Feature" },
		{ glyph: { _tag: "Person", id: "maya", name: "Maya Chen", agent: false }, label: "Maya Chen" },
		{ glyph: { _tag: "Person", id: "agent", name: "Triage agent", agent: true }, label: "Triage agent" },
	],
]
const projects = [
	{ id: "site", name: "Website", owner: "Maya", status: "In progress" },
	{ id: "docs", name: "Docs", owner: "Eli", status: "Complete" },
	{ id: "api", name: "API", owner: "Sam", status: "Planned" },
]

export const ControlPreview = Html.component({
	name: "ControlPreview",
	props: Schema.Struct({ slug: Schema.String }),
	model: Schema.Struct({ popover: Schema.Boolean, status: Schema.String }),
	message: Message,
	restore: false,
}).make({
	init: () => ({ popover: false, status: "doing" }),
	update: {
		PopoverChanged: ($, { open }) => $.evolve({ popover: open }),
		PickedStatus: ($, { value }) => $.evolve({ status: value }),
	},
	view: (h, model): View.Content<typeof Message.Type> => {
		const row = (children: View.Children<typeof Message.Type, never>) =>
			h.div.attrs(sx(preview.row)).children(children)
		switch (h.props.slug) {
			case "status":
				return h.div
					.attrs(sx(preview.stack))
					.children(
						row([
							StatusBadge(h, { tone: "neutral", label: "Pending" }),
							StatusBadge(h, { tone: "info", label: "Running" }),
							StatusBadge(h, { tone: "warning", label: "Waiting" }),
							StatusBadge(h, { tone: "success", label: "Completed" }),
							StatusBadge(h, { tone: "danger", label: "Failed" }),
						]),
					)
			case "table":
				return h.div.attrs(sx(preview.wide)).children(
					Table(h, {
						caption: "Projects",
						rows: projects,
						rowKey: ({ id }) => id,
						empty: "No projects.",
						columns: [
							{ key: "name", heading: "Name", rowHeader: true, cell: ({ name }) => name },
							{ key: "owner", heading: "Owner", cell: ({ owner }) => owner },
							{ key: "status", heading: "Status", cell: ({ status }) => status },
						],
					}),
				)
			case "page-header":
				return h.div.attrs(sx(preview.wide)).children(
					PageHeader(h, {
						title: "Projects",
						headingLevel: 2,
						description: "Plan and share work across your team.",
						actions: Button(h, { tone: "primary" }).children("New project"),
					}),
				)
			case "input":
				return h.div.attrs(sx(preview.stack)).children(
					FormField(h, { id: "preview-name", label: "Name" }, (attrs) =>
						Input(h).attrs({ ...attrs, placeholder: "Website refresh" }),
					),
					FormField(h, { id: "preview-visibility", label: "Visibility" }, (attrs) =>
						Select(h).attrs(attrs).children(h.option.children("Team"), h.option.children("Private")),
					),
					FormField(h, { id: "preview-description", label: "Description" }, (attrs) =>
						Textarea(h).attrs({ ...attrs, rows: "2", placeholder: "Add a short description" }),
					),
				)
			case "popover":
				return h.div.attrs(sx(tokenStyles.overlayStage)).children(
					PopoverTrigger(h, { target: "preview-share", style: buttonStyle({}) }).children("Share…"),
					Popover(h, {
						id: "preview-share",
						open: model.popover,
						label: "Share",
						onOpenChange: (open) => Message.PopoverChanged({ open }),
						children: [ShareContent(h)],
					}),
					// the popover as it looks open, drawn in place while it's closed; the button opens the real one
					!model.popover && h.div.attrs({ inert: "", "aria-hidden": "true", "data-still": "", ...sx(tokenStyles.surface) }).children(ShareContent(h)),
				)
			case "combobox":
				return h.div.attrs(sx(tokenStyles.overlayStage)).children(
					Combobox(h, {
						props: {
							agentId: "gallery-status",
							name: "Status",
							options: statuses,
							selected: model.status,
							empty: statuses[0],
							iconOnly: false,
						},
						onEmit: { RequestedChange: ({ value }) => Message.PickedStatus({ value }) },
					}),
					// its list as it looks open, drawn in place; the button above opens the real one
					h.div.attrs({ inert: "", "aria-hidden": "true", "data-still": "", ...sx(tokenStyles.surface, tokenStyles.list) }).children(
						h.div.attrs(sx(tokenStyles.listFilter)).children("Change status…"),
						statuses.map(({ value, label, glyph }) =>
							h.div.key(value).attrs(sx(tokenStyles.option, value === model.status && tokenStyles.optionActive)).children(
								GlyphView(h, glyph),
								h.span.attrs(sx(tokenStyles.optionLabel)).children(label),
								value === model.status && h.span.attrs(sx(tokenStyles.check)).children("✓"),
							)),
					),
				)
			case "copy-button":
				return row([
					h.code.children("acme.app/join/7KQ2"),
					CopyButton(h, { props: { value: "https://acme.app/join/7KQ2", label: "Copy", accessibleName: "Copy invite link" } }),
				])
			case "alert":
				return h.div
					.attrs(sx(preview.stack))
					.children(
						Callout(h, { title: "Runs every weekday" }, "This workflow starts at 9:00 in the workspace’s time zone."),
						Callout(h, { tone: "danger", title: "Couldn’t reach the API" }, "Check the connection’s key in Settings, then run it again."),
					)
			case "glyphs":
				return h.div.attrs(sx(preview.stack)).children(
					glyphRows.map((glyphs, i) =>
						h.div.key(String(i)).attrs(sx(preview.row)).children(
							glyphs.map(({ glyph, label }) =>
								h.span.key(label).attrs(sx(preview.row)).children(GlyphView(h, glyph), label)),
						)),
				)
			case "themes":
				return h.div.attrs(sx(tokenStyles.board)).children(
					tokenGroups.map(([title, names]) =>
						h.div.key(title).attrs(sx(tokenStyles.group)).children(
							h.p.attrs(sx(tokenStyles.groupTitle)).children(title),
							h.div.attrs(sx(tokenStyles.swatches)).children(
								names.map((name) =>
									h.div.key(name).attrs(sx(tokenStyles.swatch)).children(
										h.span.attrs({ "aria-hidden": "true", ...sx(tokenStyles.chip, tokenStyles[name]) }),
										h.code.attrs(sx(tokenStyles.name)).children(name),
									)),
							),
						)),
					h.div.attrs(sx(tokenStyles.group)).children(
						h.p.attrs(sx(tokenStyles.groupTitle)).children("Type"),
						h.div.attrs(sx(tokenStyles.ramp)).children(
							h.span.attrs(sx(tokenStyles.xxl)).children("Aa"),
							h.span.attrs(sx(tokenStyles.xl)).children("Heading"),
							h.span.attrs(sx(tokenStyles.lg)).children("Title"),
							h.span.attrs(sx(tokenStyles.base)).children("Body text"),
							h.span.attrs(sx(tokenStyles.sm)).children("Caption"),
						),
					),
					// status, priority and choice colors: each label in its own color on a tinted pill
					[["Status", tokensOf(status)], ["Priority", tokensOf(priority)], ["Choice", tokensOf(choice)]].map(([title, palette]) =>
						h.div.key(String(title)).attrs(sx(tokenStyles.group)).children(
							h.p.attrs(sx(tokenStyles.groupTitle)).children(String(title)),
							h.div.attrs({ ...sx(preview.row), role: "list", "aria-label": String(title) }).children(
								Object.entries(palette as Readonly<Record<string, string>>).map(([key, value]) =>
									h.span.key(key).attrs({
										role: "listitem",
										...sx(preview.pill),
										style: `color: ${value}; background-color: color-mix(in srgb, ${value} 12%, transparent)`,
									}).children(key)),
							),
						)),
				)
			default:
				return h.p.attr("role", "status").children("See the source below for this component’s API.")
		}
	},
})
