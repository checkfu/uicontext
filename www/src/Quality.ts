import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { PieceQuality, QualityReport } from "../../scripts/quality.ts"
import { repository } from "./pages.ts"
import { sourceHref } from "./components.ts"
import { DocHeader, Section } from "./Docs.ts"
import { Icon } from "./icons.ts"
import { prose } from "./prose.ts"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx, visuallyHidden } from "../../src/Sx.ts"
import { color, leading, motion, tracking } from "../../src/tokens.stylex.ts"

// What CI measured for each piece (scripts/quality.ts writes it before the site build), shown on the
// /quality page. A build without the file doesn't show it.

const HOVER = "@media (hover: hover) and (pointer: fine)"
const text = `color-mix(in srgb, ${color.fg} 80%, ${color.panel})`

const tally = stylex.create({
	list: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 13rem), 1fr))", gap: "0.75rem", margin: 0 },
	item: {
		display: "flex",
		flexDirection: "column-reverse",
		justifyContent: "flex-end",
		gap: "0.375rem",
		minWidth: 0,
		paddingBlock: "1rem",
		paddingInline: "1.125rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "0.75rem",
		backgroundColor: color.raised,
	},
	label: { color: color.muted, fontSize: "0.8125rem", lineHeight: leading.body },
	figure: { margin: 0, color: color.fg, fontSize: "1.5rem", fontWeight: 600, letterSpacing: tracking.display, lineHeight: leading.title, fontVariantNumeric: "tabular-nums" },
	commit: { color: color.muted, fontSize: "0.8125rem" },
})

const checks = stylex.create({
	group: { marginTop: "0.5rem", fontSize: "1rem", fontWeight: 600, letterSpacing: tracking.title },
	list: { display: "grid", gap: "0.875rem", margin: 0, maxWidth: "42rem" },
	name: { display: "flex", flexWrap: "wrap", alignItems: "baseline", rowGap: "0.25rem", columnGap: "0.625rem", fontWeight: 600, fontSize: "0.9375rem" },
	link: { color: color.fg, textUnderlineOffset: "0.2em" },
	text: { marginTop: "0.25rem", marginBottom: 0, marginInline: 0, color: text, fontSize: "0.875rem", lineHeight: leading.prose, textWrap: "pretty" },
	count: { color: color.muted, fontSize: "0.8125rem", fontWeight: 400, fontVariantNumeric: "tabular-nums" },
})

// the pieces table scrolls sideways inside its frame; the name stays in view while the numbers scroll
const table = stylex.create({
	scroll: { minWidth: 0, overflowX: "auto", overscrollBehaviorX: "contain", borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: "0.75rem", outlineOffset: { default: null, ":focus-visible": "-2px" } },
	root: { width: "100%", minWidth: "40rem", borderCollapse: "collapse", fontSize: "0.84375rem", lineHeight: leading.body },
	head: {
		paddingBlock: "0.625rem",
		paddingInline: "0.875rem",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: color.raised,
		color: color.muted,
		fontSize: "0.75rem",
		fontWeight: 500,
		textAlign: "start",
		whiteSpace: "nowrap",
	},
	cell: { paddingBlock: "0.625rem", paddingInline: "0.875rem", borderBottomWidth: 1, borderBottomStyle: "solid", borderBottomColor: color.line, color: text },
	last: { borderBottomWidth: 0 },
	first: { position: "sticky", insetInlineStart: 0, zIndex: 1, minWidth: "10rem" },
	firstCell: { backgroundColor: color.panel },
	link: { color: color.fg, textUnderlineOffset: "0.2em" },
	num: { textAlign: "end", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	kind: { color: color.muted },
	sortable: { paddingBlock: 0, paddingInline: 0 },
	sort: {
		width: "100%",
		display: "inline-flex",
		alignItems: "center",
		gap: "0.25rem",
		paddingBlock: "0.625rem",
		paddingInline: "0.875rem",
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: "inherit", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		font: "inherit",
		cursor: "pointer",
		scale: { default: null, ":active": motion.press },
		transitionProperty: "color, scale",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	sortEnd: { justifyContent: "flex-end" },
	sorted: { color: color.fg },
	up: { rotate: "180deg" },
})

const found = import.meta.glob<QualityReport>("./generated/quality.json", { eager: true, import: "default" })
export const report: QualityReport | undefined = Object.values(found)[0]

const decimal = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const whole = new Intl.NumberFormat("en-US")
export const kb = (bytes: number) => `${decimal.format(bytes / 1000)} kB`
const plural = (n: number, one: string, many: string) => `${whole.format(n)} ${n === 1 ? one : many}`

/** Where each measurement comes from. */
const source = {
	size: "scripts/quality.ts",
	a11y: "scripts/verify-a11y.ts",
	hydration: "scripts/verify-a11y.ts",
	touch: "scripts/verify-touch-targets.ts",
	"layout-shift": "scripts/verify-layout-shift.ts",
	install: "scripts/verify-consumer.ts",
	keyboard: "test/keyboard.test.ts",
	rtl: "eslint.config.js",
	arrows: "test/rtl-arrow-keys.test.ts",
	tests: "test",
	lint: "eslint.config.js",
	browser: "test/browser",
	worst: "www/src/Themes.ts",
} as const

/** The same, as the table's column names them. */
const checkShort = { a11y: "axe", hydration: "hydration", touch: "touch", "layout-shift": "layout shift", install: "install" } as const

const SortKey = Schema.Literals(["name", "js", "css", "tests"])
type SortKey = typeof SortKey.Type

const Message = UiSchema.TaggedEnum({ PickedSort: { key: SortKey } })

export const kindLabel = { component: "Component", block: "Block", template: "Template" } as const

const value = (piece: PieceQuality, key: SortKey): number | string =>
	key === "name" ? piece.title.toLowerCase()
		: key === "js" ? piece.size?.jsGzip ?? -1
		: key === "css" ? piece.size?.cssGzip ?? -1
		: piece.tests

const median = (values: ReadonlyArray<number>) => {
	const sorted = [...values].sort((a, b) => a - b)
	return sorted.length === 0 ? 0 : sorted[Math.floor(sorted.length / 2)]!
}

/** One check: its name, what it asks, its source and how many it covers. */
export interface QualityCheck { readonly name: string; readonly text: string; readonly path: string; readonly count?: string | undefined }

/** The totals and the checks CI ran, in the page's order: the page and its Markdown twin print them. */
export const summary = (report: QualityReport) => {
	const { pieces, suite } = report
	const has = (check: PieceQuality["checks"][number]) => pieces.filter((piece) => piece.checks.includes(check)).length
	const components = pieces.filter((piece) => piece.kind === "component")
	const sized = components.flatMap((piece) => piece.size === null ? [] : [piece.size])
	const ci = new Set<string>(report.ci)
	const when = (id: string, check: QualityCheck): ReadonlyArray<QualityCheck> => (ci.has(id) ? [check] : [])
	const totals: ReadonlyArray<readonly [string, string]> = [
		[whole.format(pieces.length), `pieces: ${plural(components.length, "component", "components")}, ${plural(pieces.filter((p) => p.kind === "block").length, "block", "blocks")}, ${plural(pieces.filter((p) => p.kind === "template").length, "template", "templates")}`],
		[whole.format(suite.unit.cases + suite.browser.cases), `tests: ${whole.format(suite.unit.cases)} unit, ${whole.format(suite.browser.cases)} in a browser`],
		...(ci.has("a11y") ? [[whole.format(has("a11y") * 2), "page loads through axe, light and dark"] as const] : []),
		[kb(median(sized.map((size) => size.jsGzip))), "median component JavaScript, gzipped"],
		[kb(median(sized.map((size) => size.cssGzip))), "median component CSS, gzipped"],
		...(ci.has("install") ? [[whole.format(has("install")), "pieces installed into fresh apps"] as const] : []),
	]
	const groups: ReadonlyArray<readonly [string, ReadonlyArray<QualityCheck>]> = [
		["Lints", [
			{ name: "Logical properties", text: "Styles name sides by reading direction (`insetInlineStart`, `paddingInlineEnd`), so layouts hold in right-to-left text.", path: source.lint, count: ci.has("rtl") ? plural(pieces.filter((p) => p.rtl).length, "piece", "pieces") : undefined },
			{ name: "Hover gating", text: "Hover styles apply only to fine pointers, so a tap never leaves one stuck.", path: source.lint },
			{ name: "Motion tokens", text: "Curves and durations come from motion tokens. No ease-in, no `transition: all`, no layout properties animated.", path: source.lint },
			{ name: "Shape roles", text: "Corners, lift and heights come from theme roles, so a theme reshapes every piece.", path: source.lint },
		]],
		["In a browser", [
			...when("a11y", { name: "Accessibility", text: "axe loads every component page and preview in light and dark. A serious or critical issue fails.", path: source.a11y, count: plural(has("a11y"), "page", "pages") }),
			...when("hydration", { name: "Server render and hydration", text: "Every page is rendered on the server. The accessibility check waits for each preview to hydrate.", path: source.hydration, count: plural(has("hydration"), "page", "pages") }),
			...when("touch", { name: "Touch targets", text: "At 390px with a coarse pointer, every control is at least 44 by 44px.", path: source.touch, count: plural(has("touch"), "page", "pages") }),
			...when("layout-shift", { name: "Layout shift", text: "Key pages load on a slow connection at 390 and 1440px. A shift of 0.05 or more fails.", path: source["layout-shift"], count: plural(has("layout-shift"), "piece", "pieces") }),
			...when("keyboard", { name: "Keyboard tables", text: "Every key a page lists must be one its source handles.", path: source.keyboard, count: plural(pieces.filter((p) => p.keys > 0).length, "piece", "pieces") }),
			...when("browser", { name: "Browser tests", text: "Tests drive pieces with the mouse, the keyboard and touch in Chromium.", path: source.browser, count: plural(suite.browser.cases, "test", "tests") }),
		]],
		["Install and data", [
			...when("install", { name: "Install tests", text: "The CLI installs pieces into fresh apps. Each app must typecheck, build and work in a browser.", path: source.install, count: plural(has("install"), "piece", "pieces") }),
			{ name: "Worst-case data", text: "Previews switch to worst-case data, such as very long, missing or right-to-left text.", path: source.worst, count: plural(pieces.filter((p) => p.worstCase).length, "piece", "pieces") },
			{ name: "Size", text: "Each piece is built alone, minified and gzipped. Effect and the StyleX runtime are left out, since every piece shares them.", path: source.size },
		]],
	]
	return { totals, groups }
}

/** What the table's last column lists for `piece`. */
export const checkedBy = (piece: PieceQuality) =>
	[...piece.checks.map((check) => checkShort[check]), ...(piece.keys > 0 ? ["keyboard"] : []), ...(piece.rtl ? ["right-to-left"] : [])].join(", ")

const Words = <M>(h: Html.H<M>, text: string): View.Content<M> =>
	h.span.children(text.split(/(`[^`]+`)/u).map((part) => (part.startsWith("`") ? h.code.children(part.slice(1, -1)) : part)))

/** One check: what it asks, how many pieces it covers, and its source. */
const Check = <M>(h: Html.H<M>, name: string, text: string, path: string, count?: string): View.Content<M> =>
	h.div.key(name).children(
		h.dt.attrs(sx(checks.name)).children(h.a.attrs({ href: sourceHref(path), ...sx(checks.link) }).children(name), count === undefined ? null : h.span.attrs(sx(checks.count)).children(count)),
		h.dd.attrs(sx(checks.text)).children(Words(h, text)),
	)


/** /quality: what every piece must pass, how it's checked, and every piece's numbers. */
export const QualityPage = Html.component({
	name: "QualityPage",
	model: Schema.Struct({ sort: SortKey, descending: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ sort: "js" as const, descending: true }),
	update: {
		PickedSort: ($, { key }) => $.evolve(key === $.model.sort ? { descending: !$.model.descending } : { sort: key, descending: key !== "name" }),
	},
	view: (h, { sort, descending }): View.Content<typeof Message.Type> => {
		const header = DocHeader(h, {
			path: "/quality",
			trail: [],
			title: "Quality",
			description: "What every piece must pass before the site deploys, and what each one measured in CI.",
		})
		if (report === undefined) {
			return h.article.attrs({ "data-copy-page": "", ...sx(prose.page) }).children(
				header,
				h.p.children(Words(h, "This build has no measurements. CI writes them with `bun scripts/quality.ts` before it builds the site.")),
			)
		}
		const { pieces, commit } = report
		const { totals: figures, groups } = summary(report)
		const rows = [...pieces].sort((a, b) => {
			const [x, y] = [value(a, sort), value(b, sort)]
			const order = typeof x === "string" && typeof y === "string" ? x.localeCompare(y) : Number(x) - Number(y)
			return (descending ? -order : order) || a.title.localeCompare(b.title)
		})
		const SortHeader = (key: SortKey, label: string, numeric: boolean) =>
			h.th.key(key).attrs({ scope: "col", "aria-sort": sort === key ? (descending ? "descending" : "ascending") : undefined, ...sx(table.head, numeric && table.num, key === "name" && table.first, table.sortable) }).children(
				h.button.attrs({ type: "button", ...sx(table.sort, numeric && table.sortEnd, sort === key && table.sorted) }).on("click", Message.PickedSort({ key })).children(
					label,
					sort === key ? Icon(h, "down", 12, !descending && table.up) : null,
				),
			)
		return h.article.attrs({ "data-copy-page": "", ...sx(prose.page) }).children(
			header,
			Section(h, "totals", "Totals", [
				h.dl.attrs(sx(tally.list)).children(figures.map(([figure, label]) =>
					h.div.key(label).attrs(sx(tally.item)).children(h.dt.attrs(sx(tally.label)).children(label), h.dd.attrs(sx(tally.figure)).children(figure)))),
				h.p.attrs(sx(tally.commit)).children(
					"Measured on commit ",
					h.a.attr("href", `${repository}/commit/${commit}`).children(h.code.children(commit.slice(0, 7))),
				),
			]),
			Section(h, "checks", "Checks", [
				h.p.children("Every push runs these. The site deploys only when all pass."),
				...groups.flatMap(([title, list]): ReadonlyArray<View.Content<typeof Message.Type>> => [
					h.h3.key(title).attrs(sx(checks.group)).children(title),
					h.dl.key(`${title}-checks`).attrs(sx(checks.list)).children(list.map((check) => Check(h, check.name, check.text, check.path, check.count))),
				]),
			]),
			Section(h, "pieces", "Every piece", [
				h.div.attrs({ role: "region", "aria-label": "Every piece", tabindex: "0", ...sx(table.scroll) }).children(
					h.table.attrs(sx(table.root)).children(
						h.caption.attrs(sx(visuallyHidden)).children("Every piece's measurements. Column headers sort."),
						h.thead.children(h.tr.children(
							SortHeader("name", "Piece", false),
							h.th.attrs({ scope: "col", ...sx(table.head) }).children("Kind"),
							SortHeader("js", "JS", true),
							SortHeader("css", "CSS", true),
							SortHeader("tests", "Tests", true),
							h.th.attrs({ scope: "col", ...sx(table.head) }).children("Checked by"),
						)),
						h.tbody.children(rows.map((piece, i) => {
							const cell = (...styles: ReadonlyArray<Style>) => sx(table.cell, i === rows.length - 1 && table.last, ...styles)
							return h.tr.key(piece.slug).children(
								h.td.attrs(cell(table.first, table.firstCell)).children(h.a.attrs({ href: piece.href, ...sx(table.link) }).children(piece.title)),
								h.td.attrs(cell(table.kind)).children(kindLabel[piece.kind]),
								h.td.attrs(cell(table.num)).children(piece.size === null ? "—" : kb(piece.size.jsGzip)),
								h.td.attrs(cell(table.num)).children(piece.size === null ? "—" : kb(piece.size.cssGzip)),
								h.td.attrs(cell(table.num)).children(whole.format(piece.tests)),
								h.td.attrs(cell(table.kind)).children(checkedBy(piece) || "—"),
							)
						})),
					),
				),
			]),
		)
	},
})
