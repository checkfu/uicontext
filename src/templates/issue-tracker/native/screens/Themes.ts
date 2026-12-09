import * as Native from "@effect/ui-native/Native"
import { Command, Component, UiSchema } from "effect/ui"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatMoney } from "../../../../domain/Format.ts"
import { Button } from "../../../../native/Button.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Menu } from "../../../../native/Menu.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type Customers, emptyCustomers } from "../../domain/Customers.ts"
import { emptyThemeBook, rankedThemes, ThemeChange, themeNameProblem } from "../../domain/Themes.ts"
import { ListCustomers } from "../../queries/Customers.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { ChangeTheme, FindThemes, GetThemes } from "../../queries/Themes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ThemesLive } from "../../services/Themes.ts"

// Customer feedback themes on a phone, from the same service as the web: find themes, then confirm,
// rename (in a sheet), merge or dismiss each; suggested requests wait on top.

const ThemesMessage = UiSchema.TaggedEnum({
	PressedFind: {},
	Found: {},
	PressedChange: { change: ThemeChange },
	PressedRename: { theme: Schema.String, name: Schema.String, summary: Schema.String },
	ChangedName: { value: Schema.String },
	ChangedSummary: { value: Schema.String },
	PressedSave: {},
	ClosedRename: {},
	Settled: { problem: Schema.NullOr(Schema.String) },
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { gap: t.space.lg, padding: t.space.lg, paddingBottom: t.space.xxl },
	stack: { gap: t.space.lg },
	lede: { ...t.type.meta, color: t.color.muted },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	card: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	body: { ...t.type.body, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	problem: { ...t.type.meta, color: t.color.danger },
	actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
} as const))

const usd = (n: number) => formatMoney(n, "USD", { maximumFractionDigits: 0 })
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`
const settled = Command.match({ onSuccess: () => ThemesMessage.Settled({ problem: null }), onFailure: ({ reason }: { readonly reason: string }) => ThemesMessage.Settled({ problem: reason }) })

const ThemesScreenNoDeps = Native.component({
	name: "TrackerThemes",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		finding: Schema.Boolean,
		problem: Schema.NullOr(Schema.String),
		renaming: Schema.NullOr(Schema.Struct({ theme: Schema.String, name: Schema.String, summary: Schema.String, problem: Schema.NullOr(Schema.String) })),
	}),
	message: ThemesMessage,
	reads: { theme: themeSource },
	queries: { book: { query: GetThemes, args: () => ({}) }, customers: { query: ListCustomers, args: () => ({}) } },
}).make({
	init: () => ({ finding: false, problem: null, renaming: null }),
	update: {
		PressedFind: ($) => ($.model.finding ? $.model : $.evolve({ finding: true, problem: null }).run(FindThemes.make({}).pipe(Command.match({
			onSuccess: () => ThemesMessage.Found(),
			onFailure: ({ reason }) => ThemesMessage.Settled({ problem: reason }),
		})))),
		Found: ($) => $.evolve({ finding: false }),
		PressedChange: ($, { change }) => $.evolve({ problem: null }).run(ChangeTheme.make({ change }).pipe(settled)),
		PressedRename: ($, { theme, name, summary }) => $.evolve({ renaming: { theme, name, summary, problem: null } }),
		ChangedName: ($, { value }) => $.evolve({ renaming: (r) => (r === null ? r : { ...r, name: value, problem: null }) }),
		ChangedSummary: ($, { value }) => $.evolve({ renaming: (r) => (r === null ? r : { ...r, summary: value, problem: null }) }),
		PressedSave: ($) => {
			const r = $.model.renaming
			if (r === null) return $.model
			const problem = themeNameProblem(r.name, r.summary)
			if (problem !== null) return $.evolve({ renaming: { ...r, problem } })
			return $.run(ChangeTheme.make({ change: { _tag: "Rename", theme: r.theme, name: r.name, summary: r.summary } }).pipe(Command.match({
				onSuccess: () => ThemesMessage.ClosedRename(),
				onFailure: ({ reason }) => ThemesMessage.Settled({ problem: reason }),
			})))
		},
		ClosedRename: ($) => $.evolve({ renaming: null }),
		Settled: ($, { problem }) => $.evolve({ finding: false, problem, renaming: (r) => (r === null || problem === null ? r : { ...r, problem }) }),
		PressedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const page = h.props.page
		const book = AsyncResult.getOrElse(h.queries.book, () => emptyThemeBook)
		const data: Customers = AsyncResult.getOrElse(h.queries.customers, () => emptyCustomers)
		const ranked = rankedThemes(book.themes, data)
		const finding = model.finding || book.lastRun?.finding === true
		const customerName = (id: string) => data.customers.find((c) => c.id === id)?.name ?? "A customer"
		const last = book.lastRun
		const card = ({ theme, demand }: (typeof ranked)[number]) => {
			const others = book.themes.filter((t) => t.id !== theme.id)
			return h.view.key(theme.id).style(s.card).prop("testID", `theme-${theme.id}`).children(
				h.text.style(s.name).prop("role", "heading").children(theme.name),
				h.text.style(s.meta).children([count(demand.requests, "request"), count(demand.customers, "customer"), demand.revenue > 0 ? `${usd(demand.revenue)} a year` : ""].filter((x) => x !== "").join(" · ")),
				h.text.style(s.body).children(theme.summary),
				...theme.requests.flatMap((id) => {
					const r = data.requests.find((x) => x.id === id)
					return r === undefined ? [] : [h.text.key(id).style(s.meta).prop("numberOfLines", 2).children(`${customerName(r.customer)}: ${r.body}`)]
				}),
				h.view.style(s.actions).children(
					theme.stage === "proposed" && Button(h, { label: "Confirm", size: "sm", tone: "primary", onPress: ThemesMessage.PressedChange({ change: { _tag: "Confirm", theme: theme.id } }), testID: `confirm-${theme.id}` }),
					Button(h, { label: "Rename", size: "sm", emphasis: "outline", onPress: ThemesMessage.PressedRename({ theme: theme.id, name: theme.name, summary: theme.summary }) }),
					others.length > 0 && Menu(h, {
						key: `merge:${theme.id}`,
						props: { label: "Merge", title: `Merge ${theme.name} into`, size: "sm", entries: others.map((o) => ({ _tag: "Item" as const, value: o.id, label: o.name })) },
						onEmit: { RequestedPick: ({ value }) => ThemesMessage.PressedChange({ change: { _tag: "Merge", theme: theme.id, into: value } }), RequestedToggle: () => undefined, RequestedPickRadio: () => undefined },
					}),
					Button(h, { label: "Dismiss", size: "sm", tone: "danger", emphasis: "ghost", onPress: ThemesMessage.PressedChange({ change: { _tag: "Dismiss", theme: theme.id } }) }),
				),
			)
		}
		const group = (title: string, stage: "proposed" | "confirmed", empty: string) => {
			const rows = ranked.filter((r) => r.theme.stage === stage)
			return [h.text.key(`h:${stage}`).style(s.heading).prop("role", "heading").children(`${title} · ${rows.length}`), rows.length === 0 ? h.text.key(`e:${stage}`).style(s.meta).children(empty) : null, ...rows.map(card)]
		}
		const renaming = model.renaming
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).pipe(pageScroll(h, page)).prop("keyboardShouldPersistTaps", "handled").children(
				LargeTitle(h, page),
				h.view.style(s.content).children(
					h.text.style(s.lede).children("The theme finder groups the requests no theme holds by what they ask for. Nothing is a theme until you confirm it."),
					Button(h, { label: "Find themes", busy: finding, busyLabel: "Looking for themes…", onPress: ThemesMessage.PressedFind(), testID: "find-themes" }),
					!finding && last !== null && h.text.style(s.meta).prop("role", "status").children(last.proposed === 0 ? "No new themes." : `Proposed ${count(last.proposed, "theme")}.`),
					model.problem !== null && renaming === null && h.text.style(s.problem).prop("role", "alert").children(model.problem),
					QueryView(h, AsyncResult.all({ book: h.queries.book, customers: h.queries.customers }), {
						label: "Loading themes",
						retry: ThemesMessage.PressedRetry(),
						ready: () => h.view.style(s.stack).children(
							book.suggestions.length > 0 && h.text.style(s.heading).prop("role", "heading").children(`New requests for a theme · ${book.suggestions.length}`),
							...book.suggestions.flatMap((sg) => {
								const r = data.requests.find((x) => x.id === sg.request)
								const theme = book.themes.find((t) => t.id === sg.theme)
								return r === undefined || theme === undefined ? [] : [h.view.key(sg.request).style(s.card).children(
									h.text.style(s.body).children(`${customerName(r.customer)}: ${r.body}`),
									h.text.style(s.meta).children(`Fits ${theme.name}. ${sg.reason}`),
									h.view.style(s.actions).children(
										Button(h, { label: "Add to theme", size: "sm", tone: "primary", onPress: ThemesMessage.PressedChange({ change: { _tag: "Accept", request: sg.request, theme: sg.theme } }) }),
										Button(h, { label: "Not this one", size: "sm", emphasis: "ghost", onPress: ThemesMessage.PressedChange({ change: { _tag: "Decline", request: sg.request } }) }),
									),
								)]
							}),
							...group("Proposed", "proposed", "Nothing waits for you."),
							...group("Confirmed", "confirmed", "No confirmed themes yet."),
						),
					}),
				),
			),
			renaming !== null && Sheet(h, {
				key: "rename",
				open: true,
				title: "Rename theme",
				onOpenChange: (open) => (open ? undefined : ThemesMessage.ClosedRename()),
				children: [
					TextField(h, { key: "name", label: "Name", value: renaming.name, onChange: (value) => ThemesMessage.ChangedName({ value }), testID: "theme-name" }),
					TextField(h, { key: "summary", label: "What customers want", multiline: true, value: renaming.summary, onChange: (value) => ThemesMessage.ChangedSummary({ value }) }),
					renaming.problem !== null && h.text.key("problem").style(s.problem).prop("role", "alert").children(renaming.problem),
				],
				footer: [Button(h, { label: "Save", tone: "primary", onPress: ThemesMessage.PressedSave(), testID: "save-theme" })],
			}),
		)
	},
})

export const ThemesScreen = ThemesScreenNoDeps.pipe(Component.provide(Layer.mergeAll(
	GetThemes.layer, FindThemes.layer, ChangeTheme.layer,
	ListCustomers.layer.pipe(Layer.provide(IssuesLive)),
).pipe(Layer.provide(ThemesLive))))
