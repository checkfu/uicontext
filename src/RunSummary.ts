import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx, liveRegion } from "./Sx.ts"
import { color, corner, font, motion, space, stroke, density } from "./tokens.stylex.ts"
import { Spoken } from "./Spoken.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { runSummaryLabels } from "./locale/en/runSummary.ts"
import { EnterNew } from "./EnterNew.ts"

const { t } = labels(runSummaryLabels)

// Run Summary: an agent's run folded into one line. While it works the line reads "Working · 42s"
// with what it's on ("Using the browser…") and its receipts show; once it's done it folds to
// "Worked for 2m 30s ›", and the answer below it is what people read. Open it to see each step as a
// past-tense receipt ("Opened the data room", "Read 3 files"), with the actions it took inside a page
// as small chips (Click, Navigate, Take screenshot).
//
// Whether it's open is the caller's: pass `open` and `onToggle`. Left out, it shows open while the
// run works and folded once it's done.
//
//   RunSummary(h, { seconds: 150, running: false, receipts, open: model.open, onOpenChange: (open) => Msg.ToggledRun({ open }) })

/** What a receipt touched, for its icon. */
export type ReceiptKind = "browser" | "computer" | "file" | "connector" | "search" | "sheet" | "document" | "slides" | "mail" | "think"

export interface RunReceipt {
	readonly id: string
	readonly kind: ReceiptKind
	/** what it did, in the past tense: "Opened the data room" */
	readonly text: string
	/** a quieter second part: the file, the site, "3 files" */
	readonly detail?: string | undefined
	/** what it did inside a page, in order: "Click", "Navigate to URL", "Take screenshot" */
	readonly actions?: ReadonlyArray<string> | undefined
	/** skipped for want of access, or failed: said in place of the detail */
	readonly problem?: string | undefined
}

const fine = "@media (hover: hover) and (pointer: fine)"
const coarse = "@media (pointer: coarse)"
const spin = stylex.keyframes({ to: { transform: "rotate(360deg)" } })
const enter = stylex.keyframes({ from: { opacity: 0, transform: `translateY(${motion.shift})` } })

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", minWidth: 0 },
	summary: {
		display: "inline-flex", alignItems: "center", gap: space.sm, alignSelf: "flex-start", minHeight: { default: 28, [coarse]: density.control },
		paddingInline: space.xs, marginInline: `calc(-1 * ${space.xs})`, borderRadius: `calc(${corner.card} - 4px)`, listStyle: "none", cursor: "pointer",
		color: { default: color.muted, [fine]: { default: color.muted, ":hover": color.fg } }, fontSize: font.sm, fontVariantNumeric: "tabular-nums",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		"::-webkit-details-marker": { display: "none" },
		transitionProperty: "color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
	},
	chevron: { flexShrink: 0, transitionProperty: "transform", transitionDuration: motion.base, transitionTimingFunction: motion.easeOut },
	chevronOpen: { transform: "rotate(90deg)" },
	working: { color: color.fg },
	spinner: { flexShrink: 0, animationName: { default: spin, "@media (prefers-reduced-motion: reduce)": "none" }, animationDuration: "1.1s", animationTimingFunction: "linear", animationIterationCount: "infinite" },
	current: { color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
	list: {
		display: "flex", flexDirection: "column", gap: space.xs, margin: 0, marginTop: space.xs, paddingBlock: space.xs, paddingInlineStart: space.lg, listStyle: "none",
		borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line, marginInlineStart: 7,
	},
	receipt: {
		display: "flex", flexDirection: "column", gap: space.xs, minWidth: 0, paddingBlock: 3,
		animationName: { default: enter, "@media (prefers-reduced-motion: reduce)": "none" }, animationDuration: motion.enter, animationTimingFunction: motion.easeOut,
	},
	line: { display: "flex", alignItems: "flex-start", gap: space.sm, minWidth: 0, color: color.muted, fontSize: font.sm, lineHeight: "20px" },
	icon: { display: "grid", placeItems: "center", flexShrink: 0, height: 20, color: color.faint },
	text: { minWidth: 0, overflowWrap: "anywhere" },
	strong: { color: color.fg },
	detail: { color: color.faint },
	problem: { color: color.warning },
	chips: { display: "flex", flexWrap: "wrap", gap: space.xs, paddingInlineStart: 22 },
	chip: {
		display: "inline-flex", alignItems: "center", gap: space.xs, height: 22, paddingInline: space.sm, borderRadius: corner.tag,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, color: color.muted, fontSize: font.xs, whiteSpace: "nowrap",
	},
	empty: { color: color.faint, fontSize: font.sm },
})

const paths: Record<ReceiptKind, string> = {
	browser: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20Z",
	computer: "M4 4l6.5 16 2.3-6.7L19.5 11 4 4Z",
	file: "M14 3H6v18h12V7l-4-4Zm0 0v4h4",
	connector: "M9 3v5m6-5v5M6 8h12v3a6 6 0 0 1-12 0V8Zm6 9v4",
	search: "m21 21-4.3-4.3M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z",
	sheet: "M3 4h18v16H3zm0 5h18m-18 5h18M10 4v16",
	document: "M14 3H6v18h12V7l-4-4Zm0 0v4h4M9 13h6m-6 4h4",
	slides: "M3 4h18v12H3zm9 12v4m-4 0h8",
	mail: "M3 5h18v14H3zm0 0 9 7 9-7",
	think: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z",
}
const chipPaths: ReadonlyArray<readonly [RegExp, string]> = [
	[/^click/iu, "M4 4l6.5 16 2.3-6.7L19.5 11 4 4Z"],
	[/^(navigate|open)/iu, "M5 12h14m-6-6 6 6-6 6"],
	[/screenshot/iu, "M4 7h3l2-3h6l2 3h3v13H4zm8 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z"],
	[/^wait/iu, "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2"],
	[/^(type|fill)/iu, "M4 7V5h16v2M9 19h6M12 5v14"],
	[/^scroll/iu, "M12 4v16m-5-5 5 5 5-5"],
]

const Glyph = <M>(h: Html.H<M>, d: string, size = 14) =>
	h.svg.attrs({ width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8",
		"stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }).children(h.path.attr("d", d))

/** "45s", "2m 30s", "1h 4m": how long a run took, short. */
export const formatWorked = (seconds: number) => {
	const s = Math.max(0, Math.round(seconds))
	if (s < 60) return `${s}s`
	const m = Math.floor(s / 60)
	if (m < 60) return s % 60 === 0 ? `${m}m` : `${m}m ${s % 60}s`
	const hours = Math.floor(m / 60)
	return m % 60 === 0 ? `${hours}h` : `${hours}h ${m % 60}m`
}

/** One receipt: its icon, the past-tense line, and the chips for what it did inside a page. */
export const Receipt = <M>(h: Html.H<M>, receipt: RunReceipt) =>
	h.li.key(receipt.id).attrs(sx(styles.receipt)).children(
		h.span.attrs(sx(styles.line)).children(
			h.span.attrs(sx(styles.icon)).children(Glyph(h, paths[receipt.kind])),
			h.span.attrs(sx(styles.text)).children(
				h.span.attrs(sx(styles.strong)).children(receipt.text),
				receipt.problem !== undefined
					? h.span.attrs(sx(styles.problem)).children(` · ${receipt.problem}`)
					: receipt.detail !== undefined && h.span.attrs(sx(styles.detail)).children(` · ${receipt.detail}`),
			),
		),
		(receipt.actions ?? []).length > 0 && h.span.attrs({ role: "list", "aria-label": t(h, "runSummary.actions"), ...sx(styles.chips) }).children((receipt.actions ?? []).map((action, i) =>
			h.span.key(`a${i}`).attrs({ role: "listitem", ...sx(styles.chip) }).children(
				Glyph(h, chipPaths.find(([test]) => test.test(action))?.[1] ?? paths.computer, 12),
				action,
			))),
	)

export interface RunSummaryOptions<M> {
	/** how long the run has worked, or worked in all */
	readonly seconds: number
	readonly running: boolean
	/** what it did, oldest first */
	readonly receipts: ReadonlyArray<RunReceipt>
	/** what it's on now, while running: "Using the browser" */
	readonly current?: string
	/** open: the receipts show. Left out: open while running. */
	readonly open?: boolean
	readonly onOpenChange?: (open: boolean) => M
	readonly style?: Style
}

export const RunSummary = <M>(h: Html.H<M>, options: RunSummaryOptions<M>) => {
	const open = options.open ?? options.running
	const worked = formatWorked(options.seconds)
	const label = options.running ? `Working · ${worked}` : `Worked for ${worked}`
	const summary = h.summary.attrs({ ...sx(styles.summary, options.running && styles.working) }).children(
		options.running
			? h.span.attrs(sx(styles.spinner)).children(Glyph(h, "M12 3a9 9 0 1 0 9 9", 14))
			: null,
		h.span.children(label),
		...Spoken(h, `, ${countLabel(h, options.receipts.length, "step")}`),
		h.span.attrs({ "aria-live": "polite", ...sx(liveRegion.quiet, styles.current) }).children((options.running && options.current !== undefined) ? `· ${options.current}…` : null),
		h.span.attrs(sx(styles.chevron, open && styles.chevronOpen)).children(Glyph(h, "M9 6l6 6-6 6", 13)),
	)
	const details = h.details.attrs(sx(styles.root, options.style)).open(open)
	return (options.onOpenChange === undefined ? details : details.on("toggle", ({ open: now }) => (now === open ? undefined : options.onOpenChange?.(now)))).children(
		summary,
		options.receipts.length === 0
			? h.p.attrs(sx(styles.empty, styles.list)).children(options.running ? t(h, "runSummary.gettingStarted") : t(h, "runSummary.noSteps"))
			: h.ol.attrs({ "aria-label": t(h, "runSummary.steps"), ...sx(styles.list) }).onMount(EnterNew({ key: "" })).children(options.receipts.map((r) => Receipt(h, r))),
	)
}
