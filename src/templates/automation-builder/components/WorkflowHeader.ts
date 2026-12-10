import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../Sx.ts"
import { touchArea } from "../../../touch.stylex.ts"
import { color, corner, font, motion, space, stroke, density, weight } from "../../../tokens.stylex.ts"
import { frame } from "../../../AppFrame.ts"
import { statusLabel, type WorkflowStatus } from "../domain/Workflow.ts"
import { runsHref, workflowHref } from "../routes.ts"

// A workflow's heading, shared by its editor and its run history: the name (a button that opens
// its details), what it does, its status and live version, its own controls, and the two tabs.

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	head: { display: "flex", flexWrap: "wrap", alignItems: "end", justifyContent: "space-between", columnGap: space.md, rowGap: space.sm,
		paddingTop: space.lg, paddingInline: { default: space.xl, [narrow]: space.lg },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	// one column no wider than the head: a name or description of one long word wraps rather than run off
	text: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xs, minWidth: 0, flexBasis: "18rem", flexGrow: 1, paddingBottom: space.sm },
	wrap: { minWidth: 0, overflowWrap: "anywhere" },
	titleRow: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.sm, minWidth: 0 },
	titleButton: { padding: 0, margin: 0, borderWidth: 0, backgroundColor: "transparent", color: "inherit", font: "inherit", textAlign: "start", cursor: "pointer",
		borderRadius: `calc(${corner.control} - 2px)`, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, textDecorationColor: color.lineStrong, textUnderlineOffset: 4,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap, overflowWrap: "anywhere",
		// a finger gets 44px of height on the one-line name
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: 0, insetBlock: touchArea.reach } },
	right: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", columnGap: space.lg, rowGap: space.xs },
	aside: { display: "flex", alignItems: "center", gap: space.sm, paddingBottom: space.sm },
	tabs: { display: "flex", gap: space.lg, alignSelf: "end" },
	tab: { display: "inline-flex", alignItems: "center", gap: space.xs, paddingBlock: space.sm, minHeight: { default: null, "@media (pointer: coarse)": density.control },
		minWidth: { default: null, "@media (pointer: coarse)": density.control }, justifyContent: "center",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontSize: font.sm, fontWeight: weight.medium, textDecoration: "none", borderBottomWidth: 2, borderBottomStyle: "solid", borderBottomColor: "transparent",
		marginBottom: -1, transitionProperty: "color, border-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderStartStartRadius: `calc(${corner.control} - 2px)`, borderStartEndRadius: `calc(${corner.control} - 2px)` },
	current: { color: color.fg, borderBottomColor: color.fg },
	count: { color: color.faint, fontVariantNumeric: "tabular-nums" },
	on: { color: color.success },
	changed: { color: color.warning },
	empty: { color: color.faint, fontStyle: "italic" },
})

export const WorkflowHeader = <M, const A extends View.Input<M, unknown> = never>(h: Html.H<M>, options: {
	readonly id: string
	readonly title: string
	readonly description: string
	readonly status: WorkflowStatus
	readonly tab: "editor" | "runs"
	/** the live version's number, or null before the first publish */
	readonly live?: number | null | undefined
	/** the draft has changes that aren't live */
	readonly changed?: boolean | undefined
	/** the name was pressed: open the workflow's details */
	readonly onEdit?: M | undefined
	readonly runs?: number | undefined
	/** the aside holds the on/off switch, which says On or Off itself: the status shows only a draft */
	readonly switched?: boolean | undefined
	readonly aside?: A
}) => h.div.attrs(sx(styles.head)).children(
	h.div.attrs(sx(styles.text)).children(
		h.div.attrs(sx(styles.titleRow)).children(
			h.h1.attrs(sx(frame.title, styles.wrap)).children(
				options.onEdit === undefined
					? options.title
					: h.button.attrs({ type: "button", "aria-label": `${options.title}, edit name and description`, ...sx(styles.titleButton) }).on("click", options.onEdit).children(options.title),
			),
			(options.switched !== true || options.status === "draft") && h.span.attrs(sx(frame.pill, options.status === "on" && styles.on)).children(statusLabel[options.status]),
			options.live != null && h.span.attrs(sx(frame.pill)).children(`v${options.live}`),
			options.changed === true && options.live != null && h.span.attrs(sx(frame.pill, styles.changed)).children("Unpublished changes"),
		),
		h.p.attrs(sx(frame.hint, styles.wrap, options.description === "" && styles.empty)).children(options.description === "" ? "No description yet" : options.description),
	),
	h.div.attrs(sx(styles.right)).children(
		options.aside !== undefined && h.div.attrs(sx(styles.aside)).children(options.aside),
		h.nav.attrs({ "aria-label": "Workflow", ...sx(styles.tabs) }).children(
			h.a.attrs({ href: workflowHref(options.id), "aria-current": options.tab === "editor" ? "page" : undefined, ...sx(styles.tab, options.tab === "editor" && styles.current) })
				.children("Editor"),
			h.a.attrs({ href: runsHref(options.id), "aria-current": options.tab === "runs" ? "page" : undefined, ...sx(styles.tab, options.tab === "runs" && styles.current) })
				.children("Run history", options.runs !== undefined && h.span.attrs(sx(styles.count)).children(String(options.runs))),
		),
	),
)
