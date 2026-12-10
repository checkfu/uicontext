import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import * as Agent from "../../../agent/Agent.ts"
import { Avatar } from "../../../Avatar.ts"
import { buttonStyle } from "../../../Button.ts"
import { SparkBars } from "../../../charts/SparkBars.ts"
import { Editor } from "../../../Editor.ts"
import { FactGrid } from "../../../FactGrid.ts"
import { QueryView } from "../../../QueryView.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, leading, space, stroke, weight } from "../../../tokens.stylex.ts"
import { since } from "../../shared/clock.ts"
import { nameOf, type PageVersion } from "../domain/Doc.ts"
import { GetAnalytics } from "../queries/GetAnalytics.ts"
import { GetVersions } from "../queries/GetVersions.ts"
import { ReloadDocs } from "../queries/ReloadDocs.ts"
import { DocsLive } from "../services/Docs.ts"
import { formatNumber, pluralOf } from "../../../domain/Format.ts"
import { formatTime } from "../../../domain/Time.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// The page's side panels besides comments: its history (saved versions, newest first; pick one to
// read it as it was, then restore it) and its analytics (views per day over four weeks, and who
// read it last).

const styles = stylex.create({
	root: { display: "grid", gap: space.lg, minWidth: 0 },
	list: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	version: {
		display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: space.md, rowGap: space.xxs, alignItems: "center", width: "100%",
		minHeight: { default: 44, "@media (pointer: coarse)": 52 }, paddingBlock: space.sm, paddingInline: space.md, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg, fontFamily: "inherit", textAlign: "start", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	versionOn: { backgroundColor: { default: color.selected, "@media (hover: hover) and (pointer: fine)": { default: color.selected, ":hover": color.selected } } },
	when: { fontSize: font.sm, fontWeight: weight.medium, fontVariantNumeric: "tabular-nums" },
	who: { gridColumn: "2", minWidth: 0, color: color.muted, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	diff: { fontVariantNumeric: "tabular-nums" },
	added: { color: color.success },
	removed: { color: color.danger },
	preview: { display: "grid", gap: space.md, padding: space.md, borderRadius: corner.card, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, backgroundColor: color.panel, minWidth: 0 },
	previewHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	previewTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, minWidth: 0, overflowWrap: "anywhere" },
	previewBody: { maxHeight: 360, overflowY: "auto", overscrollBehavior: "contain", minWidth: 0 },
	note: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	axis: { display: "flex", justifyContent: "space-between", color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	heading: { margin: 0, color: color.muted, fontSize: font.xs, fontWeight: weight.medium },
	viewer: { display: "flex", alignItems: "center", gap: space.md, minHeight: density.row, minWidth: 0 },
	viewerName: { flexGrow: 1, minWidth: 0, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	viewerMeta: { flexShrink: 0, color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
})

const when = (iso: string) => formatTime(Date.parse(iso), { locale: "en" }, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
const count = (n: number, one: string, many: string) => `${formatNumber(n, "en")} ${pluralOf(n, "en") === "one" ? one : many}`

/** Blocks added and removed since the version before. */
const changeOf = (version: PageVersion, before: PageVersion | undefined) => {
	if (before === undefined) return null
	const old = new Map(before.blocks.map((b) => [b.id, JSON.stringify(b.content)]))
	const ids = new Set(version.blocks.map((b) => b.id))
	const added = version.blocks.filter((b) => !old.has(b.id)).length
	const changed = version.blocks.filter((b) => old.has(b.id) && old.get(b.id) !== JSON.stringify(b.content)).length
	const removed = before.blocks.filter((b) => !ids.has(b.id)).length
	return { added: added + changed, removed }
}

export const PageHistoryMessage = UiSchema.TaggedEnum({
	PickedVersion: { version: Schema.String },
	ClickedRestore: { version: Schema.String },
	ClickedRetry: {},
})

export const PageHistoryEvents = UiSchema.TaggedEnum({
	/** put the page back as it was in this version */
	RequestedRestore: { version: Schema.String },
})

const PageHistoryProps = Schema.Struct({ page: Schema.String, now: Schema.String })
const PageHistoryModel = Schema.Struct({ picked: Schema.NullOr(Schema.String) })

const HistoryAgent = Agent.contract({
	component: "PageHistory",
	message: PageHistoryMessage,
	id: (props: typeof PageHistoryProps.Type) => `doc-workspace-history:${props.page}`,
	label: () => "Page history",
	snapshot: {
		schema: Schema.Struct({ picked: Schema.NullOr(Schema.String) }),
		from: (model: typeof PageHistoryModel.Type) => ({ picked: model.picked }),
	},
	actions: {
		PickedVersion: { description: "Show a saved version of the page by its id" },
		ClickedRestore: { description: "Restore the page to a saved version by its id", consequential: true, reversible: true },
	},
})

export const PageHistoryNoDeps = Html.component({
	name: "PageHistory",
	props: PageHistoryProps,
	model: PageHistoryModel,
	message: PageHistoryMessage,
	events: PageHistoryEvents,
	reads: { locale: localeSource },
	queries: { versions: { query: GetVersions, args: ({ props }) => ({ id: props.page }) } },
}).make({
	init: () => ({ picked: null }),
	subscriptions: ($) => [HistoryAgent($)],
	update: {
		PickedVersion: ($, { version }) => $.evolve({ picked: $.model.picked === version ? null : version }),
		ClickedRetry: ($) => $.run(ReloadDocs.make()),
		ClickedRestore: ($, { version }) => $.evolve({ picked: null }).emit(PageHistoryEvents.RequestedRestore({ version })),
	},
	view: (h, model) => h.div.children(QueryView(h, h.queries.versions, {
		label: "Loading history",
		loading: () => SkeletonList(h, { label: "Loading history", shape: "rows", count: 4 }),
		copy: { Unreachable: "Couldn’t load this page’s history.", PageNotFound: "Couldn’t load this page’s history." },
		retry: PageHistoryMessage.ClickedRetry(),
		ready: (versions) => {
			if (versions.length === 0) return h.p.attrs(sx(styles.note)).children("No earlier versions yet. Each editing session saves one.")
			const picked = versions.find((v) => v.id === model.picked)
			const latest = versions[0]!
			return h.div.attrs(sx(styles.root)).children(
				h.ul.attrs({ "aria-label": "Versions", ...sx(styles.list) }).children(versions.map((version, i) => {
					const change = changeOf(version, versions[i + 1])
					return h.li.key(version.id).children(
						h.button.attrs({ type: "button", "aria-pressed": `${version.id === model.picked}`, ...sx(styles.version, version.id === model.picked && styles.versionOn) })
							.on("click", PageHistoryMessage.PickedVersion({ version: version.id }))
							.children(
								Avatar(h, { id: version.author, name: nameOf(version.author), size: "xs", decorative: true }),
								h.span.attrs(sx(styles.when)).children(i === 0 ? `Current · ${since(version.at, h.props.now, localeOf(h, undefined) ?? "en-US")}` : when(version.at)),
								h.span.attrs(sx(styles.who)).children(
									nameOf(version.author),
									version.note !== undefined && ` · ${version.note}`,
									change !== null && h.span.attrs(sx(styles.diff)).children(
										change.added > 0 && h.span.attrs(sx(styles.added)).children(` +${change.added}`),
										change.removed > 0 && h.span.attrs(sx(styles.removed)).children(` −${change.removed}`),
									),
								),
							),
					)
				})),
				picked !== undefined && h.section.attrs({ "aria-label": `Version of ${when(picked.at)}`, ...sx(styles.preview) }).children(
					h.div.attrs(sx(styles.previewHead)).children(
						h.h3.attrs(sx(styles.previewTitle)).children(picked.title || "Untitled"),
						picked.id !== latest.id && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "primary" })) })
							.on("click", PageHistoryMessage.ClickedRestore({ version: picked.id })).children("Restore this version"),
					),
					h.p.attrs(sx(styles.note)).children(picked.id === latest.id ? "This is the page as it is now." : `As ${nameOf(picked.author)} left it on ${when(picked.at)}. Restoring keeps today’s version in history.`),
					h.div.attrs(sx(styles.previewBody)).children(Editor(h, {
						key: picked.id,
						props: { id: `version-${picked.id}`, label: `Version of ${when(picked.at)}`, blocks: picked.blocks, readOnly: true, density: "compact", handles: false },
					})),
				),
			)
		},
	})),
})

export const PageHistory = PageHistoryNoDeps.pipe(Component.provide(GetVersions.layer.pipe(Layer.provide(DocsLive))))

const PageAnalyticsMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })

export const PageAnalyticsPanelNoDeps = Html.component({
	name: "PageAnalyticsPanel",
	props: Schema.Struct({ page: Schema.String, now: Schema.String }),
	model: Schema.Struct({}),
	message: PageAnalyticsMessage,
	reads: { locale: localeSource },
	queries: { analytics: { query: GetAnalytics, args: ({ props }) => ({ id: props.page }) } },
}).make({
	init: () => ({}),
	update: { ClickedRetry: ($) => $.run(ReloadDocs.make()) },
	view: (h) => h.div.children(QueryView(h, h.queries.analytics, {
		label: "Loading analytics",
		loading: () => SkeletonList(h, { label: "Loading analytics", shape: "rows", count: 4 }),
		copy: { Unreachable: "Couldn’t load who read this page.", PageNotFound: "Couldn’t load who read this page." },
		retry: PageAnalyticsMessage.ClickedRetry(),
		ready: ({ days, viewers }) => {
			const total = days.reduce((a, b) => a + b, 0)
			const week = days.slice(-7).reduce((a, b) => a + b, 0)
			return h.div.attrs(sx(styles.root)).children(
				FactGrid(h, {
					label: "Reach",
					columns: 2,
					minWidth: 96,
					facts: [
						{ label: "Views, 28 days", value: formatNumber(total, "en") },
						{ label: viewers.length === 1 ? "Reader" : "Readers", value: formatNumber(viewers.length, "en") },
					],
				}),
				h.div.children(SparkBars(h, { values: days, label: `Views per day, the last ${days.length} days`, width: "fill", height: 64, highlight: -1, locale: "en" }), h.div.attrs(sx(styles.axis)).children(h.span.children("4 weeks ago"), h.span.children(`${count(week, "view", "views")} this week`), h.span.children("Today"))),
				h.h3.attrs(sx(styles.heading)).children("Read lately by"),
				viewers.length === 0
					? h.p.attrs(sx(styles.note)).children("Nobody has opened it in the last 28 days.")
					: h.ul.attrs(sx(styles.list)).children(viewers.slice(0, 12).map((v) => h.li.key(v.person).attrs(sx(styles.viewer)).children(
						Avatar(h, { id: v.person, name: nameOf(v.person), size: "sm", decorative: true }),
						h.span.attrs(sx(styles.viewerName)).children(nameOf(v.person)),
						h.span.attrs(sx(styles.viewerMeta)).children(`${count(v.views, "view", "views")} · ${since(v.last, h.props.now, localeOf(h, undefined) ?? "en-US")}`),
					))),
			)
		},
	})),
})

export const PageAnalyticsPanel = PageAnalyticsPanelNoDeps.pipe(Component.provide(GetAnalytics.layer.pipe(Layer.provide(DocsLive))))
