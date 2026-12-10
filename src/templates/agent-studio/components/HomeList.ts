import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { buttonStyle } from "../../../Button.ts"
import { Checkbox } from "../../../Checkbox.ts"
import { DiffStat } from "../../../DiffStat.ts"
import { EmptyState } from "../../../States.ts"
import { statusWords, WorkspaceGlyph } from "../../../WorkspaceList.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { tint } from "../../../tints.stylex.ts"
import { localeOf, localeSource } from "../../../Locale.ts"
import { emptyArrangement } from "../../../domain/Arrangement.ts"
import { since } from "../../shared/clock.ts"
import { statusOf, type Workspace } from "../domain/Workspace.ts"
import { HOME_VIEWS, homeChoices, homeRowFacts, homeSections, isHomeView, reposIn, startersIn, starterOf, viewWords } from "../domain/Home.ts"
import { GetArrangement, Organize } from "../queries/GetArrangement.ts"
import { ListRepos } from "../queries/ListRepos.ts"
import { ListWorkspaces } from "../queries/ListWorkspaces.ts"
import { workspaceHref } from "../routes.ts"
import { type BulkAction, BulkResult, bulkNotice, bulkVerb } from "./Organize.ts"
import { PillSelect } from "./Pickers.ts"
import { formatCount } from "../../../domain/Format.ts"

// Home's list, on a computer: every workspace the person can read, grouped by the status they see, with the
// pull request, cost and last activity on each row. Filter by repository, status and who started it; tick
// rows to archive, restore or mark them read together, each going through or refused on its own, as in
// Organize. Archived workspaces stay on the list, under Archived, to open and read.

export const HomeListMessage = UiSchema.TaggedEnum({
	PickedRepo: { repo: Schema.String },
	PickedView: { view: Schema.String },
	PickedPerson: { person: Schema.String },
	ToggledRow: { id: Schema.String, selected: Schema.Boolean },
	ToggledAll: { selected: Schema.Boolean },
	ClickedBulk: { action: Schema.Literals(["archive", "restore", "read"]) },
	SettledBulk: { verb: Schema.String, result: BulkResult },
})

const bulkOf = (word: "archive" | "restore" | "read"): BulkAction =>
	word === "archive" ? { _tag: "Archive" } : word === "restore" ? { _tag: "Restore" } : { _tag: "MarkRead" }

const hover = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0, containerType: "inline-size" },
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: space.sm, rowGap: space.xs, justifyContent: "space-between" },
	title: { margin: 0, fontSize: font.meta, fontWeight: weight.medium, color: color.faint },
	filters: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xxs, marginInlineStart: `calc(-1 * ${space.sm})` },
	toolbar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, minBlockSize: density.control, paddingInlineStart: space.md },
	count: { fontSize: font.meta, color: color.muted, marginInlineEnd: "auto", fontVariantNumeric: "tabular-nums" },
	section: { display: "flex", flexDirection: "column", gap: space.xs },
	// a group sits under a filled band, as the tracker groups its rows
	group: { margin: 0, display: "flex", alignItems: "center", gap: space.sm, minBlockSize: density.row, paddingInline: space.md, borderRadius: corner.control, backgroundColor: color.raised, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	groupCount: { fontSize: font.meta, fontWeight: weight.regular, color: color.faint, fontVariantNumeric: "tabular-nums" },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	row: {
		position: "relative",
		display: "grid",
		gridTemplateColumns: "auto minmax(0, 1fr) auto",
		alignItems: "center",
		columnGap: space.md,
		paddingInline: space.md,
		paddingBlock: space.xs,
		minBlockSize: density.listRow,
		borderRadius: corner.control,
		// no lines between rows: an inset band, held with a fill; it arrives at once and lingers as it leaves
		backgroundColor: { default: "transparent", ":active": color.pressed, [hover]: { default: "transparent", ":hover": color.hover, ":active": color.pressed } },
		transitionProperty: "background-color",
		transitionDuration: { default: motion.hover, [hover]: { default: motion.hover, ":hover": "0s" } },
		transitionTimingFunction: motion.ease,
	},
	// ticked rows wear the accent wash, a touch stronger under the pointer
	rowOn: { backgroundColor: { default: tint.accentWash, [hover]: { default: tint.accentWash, ":hover": tint.accentSoft } } },
	// the link fills the row, so a click anywhere but the box opens it
	link: {
		display: "grid", gridTemplateColumns: "16px minmax(0, 1fr)", alignItems: "center", columnGap: space.md, minWidth: 0,
		color: color.fg, textDecoration: "none",
		"::after": { content: "''", position: "absolute", inset: 0 },
		borderRadius: corner.control,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	box: { position: "relative", zIndex: 1, display: "inline-flex" },
	text: { display: "flex", flexDirection: "column", minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	unread: { fontWeight: weight.semibold },
	sub: { fontSize: font.meta, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	end: { display: "flex", alignItems: "center", gap: space.md, fontSize: font.meta, color: color.faint, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	// on a narrow list the row keeps its title and age; the rest is in the line under it
	wide: { display: { default: "inline-flex", "@container (max-width: 519px)": "none" } },
	notice: { margin: 0, fontSize: font.meta, color: color.muted, minBlockSize: "1lh" },
})


export const HomeList = Html.component({
	name: "HomeList",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({
		repo: Schema.String,
		view: Schema.String,
		person: Schema.String,
		selected: Schema.Array(Schema.String),
		busy: Schema.Boolean,
		notice: Schema.NullOr(Schema.String),
	}),
	message: HomeListMessage,
	reads: { locale: localeSource },
	queries: {
		workspaces: { query: ListWorkspaces, args: () => ({}) },
		repos: { query: ListRepos, args: () => ({}) },
		arrangement: { query: GetArrangement, args: () => ({}) },
	},
	restore: (model) => ({ ...model, busy: false }),
}).make({
	init: () => ({ repo: "", view: "active", person: "", selected: [], busy: false, notice: null }),
	update: {
		// a new filter starts a new pick, so nothing hidden stays ticked
		PickedRepo: ($, { repo }) => $.evolve({ repo, selected: [], notice: null }),
		PickedView: ($, { view }) => $.evolve({ view: isHomeView(view) ? view : "active", selected: [], notice: null }),
		PickedPerson: ($, { person }) => $.evolve({ person, selected: [], notice: null }),
		ToggledRow: ($, { id, selected }) => $.evolve({ selected: (ids) => (selected ? (ids.includes(id) ? ids : [...ids, id]) : ids.filter((x) => x !== id)), notice: null }),
		ToggledAll: ($, { selected }) => {
			const m = $.model
			const shown = homeSections(AsyncResult.getOrElse($.queries.workspaces, () => []), AsyncResult.getOrElse($.queries.arrangement, () => emptyArrangement), { repo: m.repo, view: isHomeView(m.view) ? m.view : "active", person: m.person })
			return $.evolve({ selected: selected ? shown.flatMap((s) => s.rows.map((w) => w.id)) : [], notice: null })
		},
		ClickedBulk: ($, { action }) => {
			const all = AsyncResult.getOrElse($.queries.workspaces, () => [])
			const picked = all.filter((w) => $.model.selected.includes(w.id))
			const bulk = bulkOf(action)
			// only the picks the action fits: an open one isn't restored, an archived one isn't archived again
			const ids = picked.filter((w) => (action === "restore" ? w.archived : !w.archived && (action === "archive" || w.unread))).map((w) => w.id)
			if (ids.length === 0 || $.model.busy) return $.model
			const verb = bulkVerb(bulk, [])
			return $.evolve({ busy: true, notice: null }).run(Organize.make({ ids, action: bulk }).pipe(Command.map((result) => HomeListMessage.SettledBulk({ verb, result }))))
		},
		// what went through leaves the picks; the refused stay ticked, named in the notice
		SettledBulk: ($, { verb, result }) => {
			const titles = new Map(AsyncResult.getOrElse($.queries.workspaces, () => []).map((w) => [w.id, w.title] as const))
			return $.evolve({ busy: false, selected: (ids) => ids.filter((id) => !result.done.includes(id)), notice: bulkNotice(verb, result, (id) => titles.get(id) ?? id) })
		},
	},
	view: (h, model) => {
		const workspaces = AsyncResult.getOrElse(h.queries.workspaces, () => [])
		if (workspaces.length === 0) return h.div.attrs({ hidden: "" })
		const arrangement = AsyncResult.getOrElse(h.queries.arrangement, () => emptyArrangement)
		const repoNames = new Map(AsyncResult.getOrElse(h.queries.repos, () => []).map((r) => [r.id, r.name] as const))
		const view = isHomeView(model.view) ? model.view : "active"
		const sections = homeSections(workspaces, arrangement, { repo: model.repo, view, person: model.person })
		const shown = sections.flatMap((s) => s.rows)
		const ticked = shown.filter((w) => model.selected.includes(w.id))
		const count = ticked.length
		const choices = homeChoices(ticked)
		const starters = startersIn(workspaces)
		const locale = localeOf(h, undefined) ?? "en-US"
		const whoWords = (who: string) => (who === "me" ? "You" : who)
		const action = (word: "archive" | "restore" | "read", label: string, offered: boolean) =>
			h.button.key(word)
				.attrs({ type: "button", "aria-disabled": !offered || model.busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
				.on("click", HomeListMessage.ClickedBulk({ action: word }))
				.children(label)
		const row = (w: Workspace) => {
			const status = statusOf(w)
			const facts = homeRowFacts(w)
			const on = model.selected.includes(w.id)
			const who = starterOf(w)
			const sub = [repoNames.get(w.repo) ?? w.repo, w.pullRequest === null ? undefined : facts.pullRequest, who === "me" ? undefined : who, w.archived || status === "idle" || status === "merged" ? undefined : statusWords[status] || undefined]
				.filter((p) => p !== undefined && p !== "").join(" · ")
			// a change the sample clock hasn't reached yet reads as just now
			const at = Date.parse(w.updatedAt) > Date.parse(h.props.now) ? h.props.now : w.updatedAt
			return h.li.key(w.id).attrs(sx(styles.row, on && styles.rowOn)).children(
				h.span.attrs(sx(styles.box)).children(Checkbox(h, { key: `pick:${w.id}`, checked: on, ariaLabel: `Select ${w.title}`, onToggle: (selected) => HomeListMessage.ToggledRow({ id: w.id, selected }) })),
				h.a.attrs({ href: workspaceHref(w.id), "aria-label": `${w.title}, ${sub}${w.unread && !w.archived ? ", unread" : ""}`, ...sx(styles.link) }).children(
					WorkspaceGlyph(h, status),
					h.span.attrs(sx(styles.text)).children(
						h.span.attrs(sx(styles.name, w.unread && !w.archived && styles.unread)).children(w.title),
						// a space between the two lines, so their words read apart
						" ",
						h.span.attrs(sx(styles.sub)).children(sub),
					),
				),
				h.span.attrs(sx(styles.end)).children(
					facts.additions + facts.deletions > 0 && h.span.attrs(sx(styles.wide)).children(DiffStat(h, { additions: facts.additions, deletions: facts.deletions })),
					h.span.attrs({ title: "What its agents cost", ...sx(styles.wide) }).children(facts.cost),
					h.span.children(since(at, h.props.now, locale)),
				),
			)
		}
		return h.section.attrs({ "aria-labelledby": h.id("title"), ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h2.attrs({ id: h.id("title"), ...sx(styles.title) }).children("Workspaces"),
				h.div.attrs({ role: "group", "aria-label": "Filter workspaces", ...sx(styles.filters) }).children(
					PillSelect(h, {
						label: "Repository", value: model.repo, picked: (repo) => HomeListMessage.PickedRepo({ repo }),
						options: [{ value: "", label: "All repositories" }, ...reposIn(workspaces).map((r) => ({ value: r, label: repoNames.get(r) ?? r }))],
					}),
					PillSelect(h, { label: "Status", value: view, picked: (v) => HomeListMessage.PickedView({ view: v }), options: HOME_VIEWS.map((v) => ({ value: v, label: viewWords(v) })) }),
					starters.length > 1 && PillSelect(h, {
						label: "Started by", value: model.person, picked: (person) => HomeListMessage.PickedPerson({ person }),
						options: [{ value: "", label: "Anyone" }, ...starters.map((p) => ({ value: p, label: whoWords(p) }))],
					}),
				),
			),
			shown.length === 0
				? EmptyState(h, { title: "No workspaces match", hint: view === "archived" ? "Nothing is archived." : "Change a filter to see more." })
				: [
					h.div.key("toolbar").attrs({ role: "toolbar", "aria-label": "Act on the ticked workspaces", ...sx(styles.toolbar) }).children(
						Checkbox(h, { key: "all", checked: count > 0 && count === shown.length, indeterminate: count > 0 && count < shown.length, ariaLabel: "Select all listed", onToggle: (selected) => HomeListMessage.ToggledAll({ selected }) }),
						h.span.attrs({ "aria-live": "polite", ...sx(styles.count) }).children(count === 0 ? formatCount(shown.length, "workspace") : `${count} selected`),
						count > 0 && [
							choices.archive && action("archive", "Archive", true),
							choices.restore && action("restore", "Restore", true),
							action("read", "Mark read", choices.markRead),
						],
					),
					...sections.map((section) => h.section.key(section.group).attrs({ "aria-labelledby": h.id(`g-${section.group}`), ...sx(styles.section) }).children(
						h.h3.attrs({ id: h.id(`g-${section.group}`), ...sx(styles.group) }).children(section.name, h.span.attrs(sx(styles.groupCount)).children(`${section.rows.length}`)),
						h.ul.attrs(sx(styles.list)).children(section.rows.map(row)),
					)),
				],
			// on the page from the start, so a screen reader hears what a bulk action did
			h.p.attrs({ role: "status", ...sx(styles.notice) }).children(model.notice ?? ""),
		)
	},
})
