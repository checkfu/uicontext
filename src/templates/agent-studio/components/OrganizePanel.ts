import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { buttonStyle } from "../../../Button.ts"
import { Checkbox } from "../../../Checkbox.ts"
import { EmptyState } from "../../../States.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { type Arrangement, type ArrangementChange, emptyArrangement, sectionName } from "../../../domain/Arrangement.ts"
import { CHOSEN_STATUSES, chosenWords } from "../domain/Workspace.ts"
import { Arrange, GetArrangement, Organize } from "../queries/GetArrangement.ts"
import { ListRepos } from "../queries/ListRepos.ts"
import { ListWorkspaces } from "../queries/ListWorkspaces.ts"
import { BulkAction, BulkResult, bulkNotice, bulkVerb, organizeOrder, placeOf, sectionId } from "./Organize.ts"
import { PillSelect } from "./Pickers.ts"

// Organize, on a computer: the person's own sidebar in one place. Tick workspaces, then archive, mark read,
// pin, file in a section or set a status on all of them at once; make, rename and remove sections. Every
// control is a native button, checkbox or select, so Tab, Space and Enter do what they say. Nobody else sees it.

const arrangementOf = ($: { readonly queries: { readonly arrangement: AsyncResult.AsyncResult<Arrangement, unknown> } }) => AsyncResult.getOrElse($.queries.arrangement, () => emptyArrangement)

/** One change to the sections: the notice when it's made, the runner's sentence when it's refused. */
const arrangeSections = (change: ArrangementChange, notice: string) =>
	Arrange.make({ change }).pipe(Command.match({
		onSuccess: () => OrganizePanelMessage.SettledChange({ notice }),
		onFailure: (e) => OrganizePanelMessage.FailedChange({ reason: e.reason }),
	}))

export const OrganizePanelMessage = UiSchema.TaggedEnum({
	ToggledRow: { id: Schema.String, selected: Schema.Boolean },
	ToggledAll: { selected: Schema.Boolean },
	ClickedBulk: { action: BulkAction },
	SettledBulk: { verb: Schema.String, result: BulkResult },
	EditedNewSection: { name: Schema.String },
	SubmittedNewSection: {},
	ClickedRename: { section: Schema.String, name: Schema.String },
	EditedRename: { name: Schema.String },
	SubmittedRename: {},
	CancelledRename: {},
	ClickedRemove: { section: Schema.String },
	SettledChange: { notice: Schema.String },
	FailedChange: { reason: Schema.String },
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0 },
	block: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0 },
	label: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.muted },
	toolbar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	count: { fontSize: font.sm, color: color.muted, marginInlineEnd: space.sm, fontVariantNumeric: "tabular-nums", minWidth: "10ch" },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", maxBlockSize: 320, overflowY: "auto", overscrollBehavior: "contain", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	row: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", alignItems: "center", columnGap: space.md, paddingInline: space.lg, paddingBlock: space.sm, cursor: "default" },
	rowOn: { backgroundColor: color.selected },
	divider: { borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	text: { display: "flex", flexDirection: "column", minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	sub: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	sectionRow: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0, minBlockSize: `calc(${density.row} - 4px)` },
	sectionName: { flexGrow: 1, minWidth: 0, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	form: { display: "flex", alignItems: "center", gap: space.sm },
	field: {
		flexGrow: 1, minWidth: 0, minBlockSize: density.control, paddingInline: space.md, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.controlLine,
		borderRadius: corner.control, backgroundColor: color.panel, color: color.fg, fontFamily: "inherit", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	notice: { margin: 0, fontSize: font.sm, color: color.muted, minBlockSize: "1lh" },
})

export const OrganizePanel = Html.component({
	name: "OrganizePanel",
	props: Schema.Struct({}),
	model: Schema.Struct({
		selected: Schema.Array(Schema.String),
		newSection: Schema.String,
		renaming: Schema.NullOr(Schema.Struct({ section: Schema.String, name: Schema.String })),
		busy: Schema.Boolean,
		notice: Schema.NullOr(Schema.String),
		error: Schema.NullOr(Schema.String),
	}),
	message: OrganizePanelMessage,
	queries: {
		workspaces: { query: ListWorkspaces, args: () => ({}) },
		repos: { query: ListRepos, args: () => ({}) },
		arrangement: { query: GetArrangement, args: () => ({}) },
	},
	restore: (model) => ({ ...model, busy: false }),
}).make({
	init: () => ({ selected: [], newSection: "", renaming: null, busy: false, notice: null, error: null }),
	update: {
		ToggledRow: ($, { id, selected }) => $.evolve({ selected: (ids) => (selected ? (ids.includes(id) ? ids : [...ids, id]) : ids.filter((x) => x !== id)), notice: null }),
		ToggledAll: ($, { selected }) => $.evolve({ selected: selected ? organizeOrder(AsyncResult.getOrElse($.queries.workspaces, () => []), arrangementOf($)).map((w) => w.id) : [], notice: null }),
		ClickedBulk: ($, { action }) => {
			if ($.model.selected.length === 0 || $.model.busy) return $.model
			const verb = bulkVerb(action, arrangementOf($).sections)
			return $.evolve({ busy: true, error: null, notice: null })
				.run(Organize.make({ ids: $.model.selected, action }).pipe(Command.map((result) => OrganizePanelMessage.SettledBulk({ verb, result }))))
		},
		// what went through leaves the selection; the refused stay ticked, so the person sees which
		SettledBulk: ($, { verb, result }) => {
			const titles = new Map(AsyncResult.getOrElse($.queries.workspaces, () => []).map((w) => [w.id, w.title] as const))
			return $.evolve({ busy: false, selected: (ids) => ids.filter((id) => !result.done.includes(id)), notice: bulkNotice(verb, result, (id) => titles.get(id) ?? id) })
		},
		EditedNewSection: ($, { name }) => $.evolve({ newSection: name, error: null }),
		SubmittedNewSection: ($) => {
			const name = sectionName($.model.newSection)
			if ($.model.busy) return $.model
			if (name === "") return $.evolve({ error: "Name the section first." })
			return $.evolve({ busy: true, error: null, notice: null }).run(arrangeSections({ _tag: "CreateSection", id: sectionId(name, arrangementOf($).sections), name }, `Added the section “${name}”.`))
		},
		ClickedRename: ($, { section, name }) => $.evolve({ renaming: { section, name }, error: null }),
		EditedRename: ($, { name }) => $.evolve({ renaming: (r) => (r === null ? null : { ...r, name }), error: null }),
		CancelledRename: ($) => $.evolve({ renaming: null, error: null }),
		SubmittedRename: ($) => {
			const r = $.model.renaming
			if (r === null || $.model.busy) return $.model
			const name = sectionName(r.name)
			return $.evolve({ busy: true, error: null, notice: null }).run(arrangeSections({ _tag: "RenameSection", section: r.section, name }, `Renamed the section to “${name}”.`))
		},
		ClickedRemove: ($, { section }) => {
			if ($.model.busy) return $.model
			const name = arrangementOf($).sections.find((s) => s.id === section)?.name ?? "section"
			return $.evolve({ busy: true, error: null, notice: null }).run(arrangeSections({ _tag: "RemoveSection", section }, `Removed “${name}”. Its workspaces are back under their repositories.`))
		},
		SettledChange: ($, { notice }) => $.evolve({ busy: false, notice, newSection: "", renaming: null }),
		FailedChange: ($, { reason }) => $.evolve({ busy: false, error: reason }),
	},
	view: (h, model) => {
		const workspaces = AsyncResult.getOrElse(h.queries.workspaces, () => [])
		const arrangement = AsyncResult.getOrElse(h.queries.arrangement, () => emptyArrangement)
		const repoNames = new Map(AsyncResult.getOrElse(h.queries.repos, () => []).map((r) => [r.id, r.name] as const))
		const rows = organizeOrder(workspaces, arrangement)
		const shown = new Set(rows.map((w) => w.id))
		const picked = model.selected.filter((id) => shown.has(id))
		const count = picked.length
		const all = rows.length > 0 && count === rows.length
		const off = count === 0 || model.busy
		const action = (key: string, label: string, bulk: BulkAction) =>
			h.button.key(key)
				.attrs({ type: "button", "aria-disabled": off ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
				.on("click", OrganizePanelMessage.ClickedBulk({ action: bulk }))
				.children(label)
		const field = (o: { readonly label: string; readonly value: string; readonly placeholder?: string; readonly edited: (v: string) => typeof OrganizePanelMessage.Type; readonly escape?: typeof OrganizePanelMessage.Type; readonly focus?: boolean }) =>
			h.input.attrs({ type: "text", "aria-label": o.label, placeholder: o.placeholder, maxlength: "40", autocomplete: "off", autofocus: o.focus === true ? "" : undefined, ...sx(styles.field) })
				.value(o.value)
				.on("input", ({ value }) => o.edited(value))
				.on("keydown", ({ key }) => (key === "Escape" && o.escape !== undefined ? o.escape : undefined), { preventDefault: true })
		return h.div.attrs(sx(styles.root)).children(
			h.section.attrs({ "aria-labelledby": h.id("workspaces"), ...sx(styles.block) }).children(
				h.h3.attrs({ id: h.id("workspaces"), ...sx(styles.label) }).children("Workspaces"),
				rows.length === 0
					? EmptyState(h, { title: "No open workspaces", hint: "Start one and it shows here." })
					: [
						h.div.key("bar").attrs({ role: "toolbar", "aria-label": "Act on the ticked workspaces", ...sx(styles.toolbar) }).children(
							Checkbox(h, { key: "all", checked: all, indeterminate: count > 0 && !all, ariaLabel: "Select all workspaces", onToggle: (selected) => OrganizePanelMessage.ToggledAll({ selected }) }),
							h.span.attrs({ "aria-live": "polite", ...sx(styles.count) }).children(count === 0 ? "None selected" : `${count} selected`),
							action("archive", "Archive", { _tag: "Archive" }),
							action("read", "Mark read", { _tag: "MarkRead" }),
							action("pin", "Pin", { _tag: "Pin", pinned: true }),
							action("unpin", "Unpin", { _tag: "Pin", pinned: false }),
							PillSelect(h, {
								label: "Move the ticked workspaces to a section", value: "", disabled: off,
								picked: (section) => OrganizePanelMessage.ClickedBulk({ action: { _tag: "File", section: section === "none" ? null : section } }),
								options: [{ value: "", label: "Move to…" }, ...arrangement.sections.map((s) => ({ value: s.id, label: s.name })), { value: "none", label: "No section" }],
							}),
							PillSelect(h, {
								label: "Set the status of the ticked workspaces", value: "", disabled: off,
								picked: (status) => OrganizePanelMessage.ClickedBulk({ action: { _tag: "Choose", status: status === "auto" ? "" : status } }),
								options: [{ value: "", label: "Status…" }, ...CHOSEN_STATUSES.map((s) => ({ value: s, label: chosenWords[s] })), { value: "auto", label: "Automatic" }],
							}),
						),
						h.ul.key("rows").attrs({ "aria-label": "Open workspaces", ...sx(styles.list) }).children(rows.map((w, i) => {
							const on = picked.includes(w.id)
							// a label: a click on the words presses its box, as in a list of checkboxes
							return h.li.key(w.id).children(h.label.attrs(sx(styles.row, i > 0 && styles.divider, on && styles.rowOn)).children(
									Checkbox(h, { key: `pick:${w.id}`, checked: on, ariaLabel: `Select ${w.title}`, onToggle: (selected) => OrganizePanelMessage.ToggledRow({ id: w.id, selected }) }),
									h.span.attrs(sx(styles.text)).children(
										h.span.attrs(sx(styles.name)).children(w.title),
										h.span.attrs(sx(styles.sub)).children(placeOf(w, arrangement, repoNames.get(w.repo))),
									),
								))
						})),
					],
			),
			h.section.attrs({ "aria-labelledby": h.id("sections"), ...sx(styles.block) }).children(
				h.h3.attrs({ id: h.id("sections"), ...sx(styles.label) }).children("Sections"),
				arrangement.sections.length === 0 && h.p.attrs(sx(styles.hint)).children("Group workspaces your own way. Only you see your sections."),
				arrangement.sections.map((s) =>
					model.renaming?.section === s.id
						? h.form.key(`rename:${s.id}`).attrs({ "aria-label": `Rename ${s.name}`, ...sx(styles.form) })
							.on("submit", OrganizePanelMessage.SubmittedRename(), { preventDefault: true })
							.children(
								field({ label: "Section name", value: model.renaming.name, edited: (name) => OrganizePanelMessage.EditedRename({ name }), escape: OrganizePanelMessage.CancelledRename(), focus: true }),
								h.button.attrs({ type: "submit", ...sx(...buttonStyle({ size: "sm", tone: "primary" })) }).children("Save"),
								h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", OrganizePanelMessage.CancelledRename()).children("Cancel"),
							)
						: h.div.key(s.id).attrs(sx(styles.sectionRow)).children(
							h.span.attrs(sx(styles.sectionName)).children(s.name),
							h.button.attrs({ type: "button", "aria-label": `Rename ${s.name}`, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
								.on("click", OrganizePanelMessage.ClickedRename({ section: s.id, name: s.name })).children("Rename"),
							h.button.attrs({ type: "button", "aria-label": `Remove ${s.name}`, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
								.on("click", OrganizePanelMessage.ClickedRemove({ section: s.id })).children("Remove"),
						)),
				h.form.attrs({ "aria-label": "New section", ...sx(styles.form) })
					.on("submit", OrganizePanelMessage.SubmittedNewSection(), { preventDefault: true })
					.children(
						field({ label: "New section name", placeholder: "New section", value: model.newSection, edited: (name) => OrganizePanelMessage.EditedNewSection({ name }) }),
						h.button.attrs({ type: "submit", "aria-disabled": model.busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) }).children("Add section"),
					),
			),
			model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
			// on the page from the start, so a screen reader hears what a bulk action did
			h.p.attrs({ role: "status", ...sx(styles.notice) }).children(model.notice ?? ""),
		)
	},
})
