import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { buttonStyle } from "./Button.ts"
import { Popover, PopoverTrigger } from "./Popover.ts"
import { sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, space, stroke, weight, family } from "./tokens.stylex.ts"
import { type CheckRun, ChecksBadge } from "./Checks.ts"
import { DiffStat } from "./DiffStat.ts"
import { iconStroke } from "./IconStroke.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { branchStripLabels } from "./locale/en/branchStrip.ts"

const { t } = labels(branchStripLabels)

// Branch Strip: the line that anchors shipping, above an agent's composer. Where the work goes and
// how big it is ("main ← agent/dark-mode +85 −12"), how it stands against the base (behind, or in
// conflict), its CI checks as a chip that opens the full list, and the next step: Create PR, View
// PR, Merge. The checks' popover holds whatever the app passes (usually `Checks`); the actions are
// the app's buttons. On a narrow screen the branch names lose their middle and the chips wrap.
//
//   BranchStrip(h, { id: "ws-4", base: "main", head: "agent/dark-mode", additions: 85, deletions: 12,
//     checks, checksOpen: model.checksOpen, toggledChecks: (open) => Msg.ToggledChecks({ open }),
//     checksPanel: [Checks(h, { ... })], actions: [Button(h).children("Create PR")] })

export interface BranchStripOptions<M, P, A> {
	/** unique on the page: names the checks' popover */
	readonly id: string
	readonly base: string
	readonly head: string
	readonly additions: number
	readonly deletions: number
	/** how the branch stands against the base: behind by some commits, or with files in conflict */
	readonly sync?: { readonly state: "behind"; readonly commits: number } | { readonly state: "conflicts"; readonly files: number } | null | undefined
	/** the sync chip's button: "Update branch", "Resolve" */
	readonly syncAction?: { readonly label: string; readonly pressed: M } | undefined
	/** the pull request, once it's open */
	readonly pullRequest?: { readonly number: number; readonly state: "draft" | "open" | "merged" | "closed" } | null | undefined
	readonly checks?: ReadonlyArray<CheckRun> | undefined
	readonly checksOpen?: boolean | undefined
	readonly toggledChecks?: ((open: boolean) => M) | undefined
	/** what the checks' popover holds, as a list: `[Checks(h, { ... })]` */
	readonly checksPanel?: P | undefined
	readonly actions?: A | undefined
}

const styles = stylex.create({
	root: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		columnGap: space.md,
		rowGap: space.sm,
		minWidth: 0,
		paddingInline: space.md,
		paddingBlock: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		fontSize: font.sm,
	},
	branches: { display: "flex", alignItems: "center", gap: space.sm, flexGrow: 1, flexBasis: "14rem", minWidth: 0, color: color.muted },
	glyph: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: 22,
		blockSize: 22,
		borderRadius: corner.tag,
		backgroundColor: tint.successSoft,
		color: color.success,
	},
	merged: { backgroundColor: `color-mix(in srgb, ${color.done} 14%, transparent)`, color: color.done },
	base: { flexShrink: 0, fontFamily: family.mono, fontSize: font.xs },
	head: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: family.mono, fontSize: font.xs, color: color.fg },
	arrow: { flexShrink: 0, color: color.faint },
	end: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, marginInlineStart: "auto" },
	chip: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 36 },
		paddingInline: space.md,
		borderRadius: corner.control,
		fontSize: font.xs,
		fontWeight: weight.medium,
		whiteSpace: "nowrap",
	},
	behind: { color: color.muted, backgroundColor: color.raised },
	conflicts: { color: color.warning, backgroundColor: tint.warningSoft },
	chipButton: { marginInlineStart: space.xs },
	checks: { gap: space.xs },
	popover: { inlineSize: "min(26rem, calc(100vw - 24px))", maxWidth: "min(26rem, calc(100vw - 24px))", maxHeight: "min(70dvh, 560px)", padding: space.lg },
})

const Branch = <M>(h: Html.H<M>, d: string) =>
	h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" })
		.children(h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }))

const pullGlyph = "M5 3v10M5 3a1.5 1.5 0 1 0 0 .01M5 13a1.5 1.5 0 1 0 0 .01M11 13a1.5 1.5 0 1 0 0 .01M11 11.5V6.5A2 2 0 0 0 9 4.5H7.5m1.5-2-2 2 2 2"

export const BranchStrip = <M, const P extends View.Input<M, unknown> = [], const A extends View.Input<M, unknown> = never>(
	h: Html.H<M>,
	o: BranchStripOptions<M, P, A>,
) => {
	const popoverId = `branch-checks-${o.id.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}`
	const checks = o.checks ?? []
	const merged = o.pullRequest?.state === "merged"
	return h.div.attrs({ role: "group", "aria-label": t(h, "branchStrip.branchHeadIntoBase", { head: o.head, base: o.base }), ...sx(styles.root) }).children(
		h.div.attrs(sx(styles.branches)).children(
			h.span.attrs(sx(styles.glyph, merged && styles.merged)).children(Branch(h, pullGlyph)),
			h.span.attrs(sx(styles.base)).children(o.base),
			h.span.attrs({ "aria-label": merged ? t(h, "branchStrip.mergedFrom") : t(h, "branchStrip.from"), ...sx(styles.arrow) }).children("←"),
			h.span.attrs({ title: o.head, ...sx(styles.head) }).children(o.head),
			DiffStat(h, { additions: o.additions, deletions: o.deletions }),
		),
		h.div.attrs(sx(styles.end)).children(
			o.sync != null && h.span.attrs(sx(styles.chip, o.sync.state === "conflicts" ? styles.conflicts : styles.behind)).children(
				o.sync.state === "conflicts" ? t(h, "branchStrip.conflictsInFormatcount", { formatCount: countLabel(h, o.sync.files, "file") }) : t(h, "branchStrip.behindBaseByFormatcount", { base: o.base, formatCount: countLabel(h, o.sync.commits, "commit") }),
				o.syncAction !== undefined && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", style: styles.chipButton })) })
					.on("click", o.syncAction.pressed).children(o.syncAction.label),
			),
			checks.length > 0 && o.toggledChecks !== undefined && [
				PopoverTrigger(h, { target: popoverId, style: buttonStyle({ size: "sm", emphasis: "outline", style: styles.checks }) })
					.attrs({ "aria-label": t(h, "branchStrip.ciChecksLength", { length: checks.length }) })
					.children(ChecksBadge(h, checks), Branch(h, "m4.5 6.5 3.5 3.5 3.5-3.5")),
				Popover(h, {
					id: popoverId,
					open: o.checksOpen === true,
					onOpenChange: o.toggledChecks,
					label: t(h, "branchStrip.ciChecks"),
					side: "bottom", align: "end",
					style: styles.popover,
					children: o.checksOpen === true && o.checksPanel !== undefined ? o.checksPanel : [],
				}),
			],
			o.actions,
		),
	)
}
