import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatMoney } from "../../../../domain/Format.ts"
import { Button } from "../../../../Button.ts"
import { FormField, Input, Select, Textarea } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { liveRegion, sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { type Customers, emptyCustomers } from "../../domain/Customers.ts"
import { emptyThemeBook, type FeedbackTheme, rankedThemes, ThemeChange, type ThemeSuggestion } from "../../domain/Themes.ts"
import { ListCustomers } from "../../queries/Customers.ts"
import { ChangeTheme, FindThemes, GetThemes } from "../../queries/Themes.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { customerHref, IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ThemesLive } from "../../services/Themes.ts"

// `/customers/themes`: what customers keep asking for. The theme finder groups the requests no theme
// holds; a proposed theme waits for a person to confirm, rename, merge or dismiss it. A request that
// fits a confirmed theme is suggested for it. Themes rank by the demand behind them.

export const ThemesPageMessage = UiSchema.TaggedEnum({
	ClickedFind: {},
	Found: { proposed: Schema.Number },
	ClickedChange: { change: ThemeChange },
	ClickedRename: { theme: Schema.String, name: Schema.String, summary: Schema.String },
	EditedName: { value: Schema.String },
	EditedSummary: { value: Schema.String },
	SubmittedRename: {},
	ClickedCancelRename: {},
	PickedMerge: { theme: Schema.String, into: Schema.String },
	Settled: { problem: Schema.NullOr(Schema.String) },
	ClickedRetry: {},
})

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 880, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg }, boxSizing: "border-box", display: "grid", gap: space.xl },
	intro: { display: "grid", gap: space.md },
	stack: { display: "grid", gap: space.xl },
	lede: { margin: 0, fontSize: font.sm, color: color.muted, maxWidth: "60ch" },
	row: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	meta: { margin: 0, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
	section: { display: "grid", gap: space.sm },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.md },
	card: { display: "grid", gap: space.sm, padding: space.lg, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, minWidth: 0 },
	head: { display: "flex", alignItems: "baseline", gap: space.sm, flexWrap: "wrap" },
	name: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg, overflowWrap: "anywhere" },
	summary: { margin: 0, fontSize: font.sm, color: color.fg },
	asks: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.xs, fontSize: font.sm },
	ask: { color: color.muted, overflowWrap: "anywhere" },
	who: { color: color.fg, fontWeight: weight.medium, textUnderlineOffset: 3 },
	form: { display: "grid", gap: space.sm },
	merge: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	push: { marginInlineStart: "auto" },
	suggestion: { display: "grid", gap: space.xs, paddingBlock: space.sm, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
})

const usd = (n: number) => formatMoney(n, "USD", { maximumFractionDigits: 0 })
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`
const settled = Command.match({ onSuccess: () => ThemesPageMessage.Settled({ problem: null }), onFailure: ({ reason }: { readonly reason: string }) => ThemesPageMessage.Settled({ problem: reason }) })

export const ThemesPageNoDeps = Html.component({
	name: "TrackerThemesPage",
	props: Schema.Struct({}),
	model: Schema.Struct({
		finding: Schema.Boolean,
		problem: Schema.NullOr(Schema.String),
		renaming: Schema.NullOr(Schema.Struct({ theme: Schema.String, name: Schema.String, summary: Schema.String })),
		merges: Schema.Record(Schema.String, Schema.String),
	}),
	message: ThemesPageMessage,
	queries: { book: { query: GetThemes, args: () => ({}) }, customers: { query: ListCustomers, args: () => ({}) } },
}).make({
	init: () => ({ finding: false, problem: null, renaming: null, merges: {} }),
	update: {
		ClickedFind: ($) => ($.model.finding ? $.model : $.evolve({ finding: true, problem: null }).run(FindThemes.make({}).pipe(Command.match({
			onSuccess: (proposed) => ThemesPageMessage.Found({ proposed }),
			onFailure: ({ reason }) => ThemesPageMessage.Settled({ problem: reason }),
		})))),
		Found: ($) => $.evolve({ finding: false }),
		ClickedChange: ($, { change }) => $.evolve({ problem: null }).run(ChangeTheme.make({ change }).pipe(settled)),
		ClickedRename: ($, { theme, name, summary }) => $.evolve({ renaming: { theme, name, summary }, problem: null }),
		EditedName: ($, { value }) => $.evolve({ renaming: (r) => (r === null ? r : { ...r, name: value }) }),
		EditedSummary: ($, { value }) => $.evolve({ renaming: (r) => (r === null ? r : { ...r, summary: value }) }),
		SubmittedRename: ($) => {
			const r = $.model.renaming
			return r === null ? $.model : $.evolve({ problem: null }).run(ChangeTheme.make({ change: { _tag: "Rename", ...r } }).pipe(Command.match({
				onSuccess: () => ThemesPageMessage.ClickedCancelRename(),
				onFailure: ({ reason }) => ThemesPageMessage.Settled({ problem: reason }),
			})))
		},
		ClickedCancelRename: ($) => $.evolve({ renaming: null }),
		PickedMerge: ($, { theme, into }) => $.evolve({ merges: (m) => ({ ...m, [theme]: into }) }),
		Settled: ($, { problem }) => $.evolve({ finding: false, problem }),
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h, model) => {
		const book = AsyncResult.getOrElse(h.queries.book, () => emptyThemeBook)
		const data: Customers = AsyncResult.getOrElse(h.queries.customers, () => emptyCustomers)
		const ranked = rankedThemes(book.themes, data)
		const proposed = ranked.filter((r) => r.theme.stage === "proposed")
		const confirmed = ranked.filter((r) => r.theme.stage === "confirmed")
		const finding = model.finding || book.lastRun?.finding === true
		const customerName = (id: string) => data.customers.find((c) => c.id === id)?.name ?? "A customer"
		const asks = (theme: FeedbackTheme) => h.ul.attrs({ "aria-label": `Requests in ${theme.name}`, ...sx(styles.asks) }).children(...theme.requests.flatMap((id) => {
			const r = data.requests.find((x) => x.id === id)
			return r === undefined ? [] : [h.li.key(id).attrs(sx(styles.ask)).children(
				h.a.attrs({ href: customerHref(r.customer), ...sx(styles.who) }).children(customerName(r.customer)),
				`: ${r.body} `,
				h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: r.issue } })), ...sx(styles.who) }).children(r.issue),
			)]
		}))
		const button = (label: string, message: typeof ThemesPageMessage.Type, options: { readonly tone?: "primary" | "danger"; readonly emphasis?: "outline" | "ghost"; readonly name?: string } = {}) =>
			Button(h, { size: "sm", ...(options.tone === undefined ? {} : { tone: options.tone }), ...(options.emphasis === undefined ? {} : { emphasis: options.emphasis }) })
				.attrs({ type: "button", ...(options.name === undefined ? {} : { "aria-label": options.name }) }).on("click", message).children(label)
		const card = ({ theme, demand }: (typeof ranked)[number]) => {
			const others = book.themes.filter((t) => t.id !== theme.id)
			const into = model.merges[theme.id] ?? ""
			const editing = model.renaming?.theme === theme.id ? model.renaming : null
			return h.li.key(theme.id).attrs({ "aria-label": `Theme ${theme.name}`, ...sx(styles.card) }).children(
				h.div.attrs(sx(styles.head)).children(
					h.h3.attrs(sx(styles.name)).children(theme.name),
					h.span.attrs(sx(styles.meta)).children([count(demand.requests, "request"), count(demand.customers, "customer"), demand.revenue > 0 ? `${usd(demand.revenue)} a year` : ""].filter((x) => x !== "").join(" · ")),
				),
				editing === null
					? h.p.attrs(sx(styles.summary)).children(theme.summary)
					: h.form.attrs({ "aria-label": `Rename ${theme.name}`, ...sx(styles.form) }).on("submit", ThemesPageMessage.SubmittedRename(), { preventDefault: true }).children(
						FormField(h, { id: `theme-name-${theme.id}`, label: "Name" }, (attrs) =>
							Input(h).attrs({ ...attrs, maxlength: "80", autocomplete: "off", autofocus: "" }).value(editing.name).on("input", ({ value }) => ThemesPageMessage.EditedName({ value }))),
						FormField(h, { id: `theme-summary-${theme.id}`, label: "What customers want" }, (attrs) =>
							Textarea(h).attrs({ ...attrs, rows: "2", maxlength: "600" }).value(editing.summary).on("input", ({ value }) => ThemesPageMessage.EditedSummary({ value }))),
						h.div.attrs(sx(styles.row)).children(
							Button(h, { size: "sm", tone: "primary" }).attrs({ type: "submit" }).children("Save"),
							button("Cancel", ThemesPageMessage.ClickedCancelRename(), { emphasis: "ghost" }),
						),
					),
				asks(theme),
				editing === null && h.div.attrs(sx(styles.row)).children(
					theme.stage === "proposed" && button("Confirm", ThemesPageMessage.ClickedChange({ change: { _tag: "Confirm", theme: theme.id } }), { tone: "primary", name: `Confirm ${theme.name}` }),
					button("Rename", ThemesPageMessage.ClickedRename({ theme: theme.id, name: theme.name, summary: theme.summary }), { emphasis: "ghost", name: `Rename ${theme.name}` }),
					others.length > 0 && h.div.attrs(sx(styles.merge)).children(
						Select(h, { size: "sm" }).attrs({ "aria-label": `Merge ${theme.name} into` }).value(into).on("change", ({ value }) => ThemesPageMessage.PickedMerge({ theme: theme.id, into: value })).children(
							h.option.attrs({ value: "" }).children("Merge into…"),
							...others.map((o) => h.option.key(o.id).attrs({ value: o.id }).children(o.name)),
						),
						into !== "" && button("Merge", ThemesPageMessage.ClickedChange({ change: { _tag: "Merge", theme: theme.id, into } }), { emphasis: "outline" }),
					),
					h.span.attrs(sx(styles.push)).children(button("Dismiss", ThemesPageMessage.ClickedChange({ change: { _tag: "Dismiss", theme: theme.id } }), { tone: "danger", emphasis: "ghost", name: `Dismiss ${theme.name}` })),
				),
			)
		}
		const suggestion = (s: ThemeSuggestion) => {
			const r = data.requests.find((x) => x.id === s.request)
			const theme = book.themes.find((t) => t.id === s.theme)
			return r === undefined || theme === undefined ? null : h.li.key(s.request).attrs(sx(styles.suggestion)).children(
				h.span.attrs(sx(styles.summary)).children(`${customerName(r.customer)}: ${r.body}`),
				h.span.attrs(sx(styles.meta)).children(`Fits ${theme.name}. ${s.reason}`),
				h.div.attrs(sx(styles.row)).children(
					button("Add to theme", ThemesPageMessage.ClickedChange({ change: { _tag: "Accept", request: s.request, theme: s.theme } }), { tone: "primary", name: `Add the request to ${theme.name}` }),
					button("Not this one", ThemesPageMessage.ClickedChange({ change: { _tag: "Decline", request: s.request } }), { emphasis: "ghost" }),
				),
			)
		}
		const section = (id: string, title: string, rows: typeof ranked, empty: string) => h.section.attrs({ "aria-labelledby": id, ...sx(styles.section) }).children(
			h.h2.attrs({ id, ...sx(styles.heading) }).children(`${title} · ${rows.length}`),
			rows.length === 0 ? h.p.attrs(sx(styles.meta)).children(empty) : h.ul.attrs(sx(styles.list)).children(...rows.map(card)),
		)
		const last = book.lastRun
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Customers", href: IssueTrackerRoute.print(IssueTrackerRoute.Customers()) }, { label: "Themes" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.intro)).children(
					h.p.attrs(sx(styles.lede)).children("The theme finder groups the requests no theme holds by what they ask for. Nothing is a theme until you confirm it."),
					h.div.attrs(sx(styles.row)).children(
						Button(h, { size: "sm", tone: "primary" }).attrs({ type: "button", disabled: finding ? "" : undefined }).on("click", ThemesPageMessage.ClickedFind()).children(finding ? "Looking for themes…" : "Find themes"),
						h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.meta) }).children(
							finding || last === null ? null : last.proposed === 0 ? "No new themes. Every request that agrees with another is in one." : `Proposed ${count(last.proposed, "theme")}.`,
						),
					),
					h.p.attrs({ role: "alert", ...sx(styles.problem) }).children(model.problem),
				),
				QueryView(h, AsyncResult.all({ book: h.queries.book, customers: h.queries.customers }), {
					label: "Loading themes",
					loading: () => SkeletonList(h, { label: "Loading themes", shape: "rows", count: 3 }),
					copy: { Unreachable: "Couldn’t load the themes." },
					retry: ThemesPageMessage.ClickedRetry(),
					ready: () => h.div.attrs(sx(styles.stack)).children(
						book.suggestions.length > 0 && h.section.attrs({ "aria-labelledby": "theme-suggestions", ...sx(styles.section) }).children(
							h.h2.attrs({ id: "theme-suggestions", ...sx(styles.heading) }).children(`New requests for a theme · ${book.suggestions.length}`),
							h.ul.attrs(sx(styles.list)).children(...book.suggestions.map(suggestion)),
						),
						section("themes-proposed", "Proposed", proposed, "Nothing waits for you. Find themes to group the requests no theme holds."),
						section("themes-confirmed", "Confirmed", confirmed, "No confirmed themes yet."),
					),
				}),
			)),
		)
	},
})

export const ThemesPage = ThemesPageNoDeps.pipe(Component.provide(Layer.mergeAll(
	GetThemes.layer, FindThemes.layer, ChangeTheme.layer,
	ListCustomers.layer.pipe(Layer.provide(IssuesLive)),
).pipe(Layer.provide(ThemesLive))))
