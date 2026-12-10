import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { GoalTree } from "../../../../src/GoalTree.ts"
import { sx } from "../../../../src/Sx.ts"

// a name with no spaces, a long summary, right-to-left words, a goal nested five deep, one with no
// reports and four-figure counts, in a column as narrow as a phone's
const styles = stylex.create({ column: { inlineSize: 320 } })

const rollUp = (onTrack: number, atRisk: number, offTrack: number, quiet: number) =>
	({ health: offTrack > 0 ? "offTrack" as const : atRisk > 0 ? "atRisk" as const : onTrack > 0 ? "onTrack" as const : undefined, onTrack, atRisk, offTrack, quiet, records: [] })

export const GoalTreeWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.column)).children(GoalTree(h, {
		goals: [
			{ id: "a", name: "ModernizeEveryBranchCatalogueAndInterlibraryLoanSystemAcrossTheRegion", depth: 0, summary: "Move nineteen branches, two archives and the mobile van onto one catalogue, with holds that follow a reader from branch to branch and fines that settle in one place.", rollUp: rollUp(1_204, 87, 3, 12), owner: "Bartholomew Featherstonehaugh-Wainwright", target: "Dec 31, 2029", progress: { done: 3_412, total: 9_870, share: 3_412 / 9_870 } },
			{ id: "b", name: "توسيع ساعات الفروع", depth: 1, rollUp: rollUp(2, 0, 0, 0), owner: "ليلى", target: "مارس ٢٠٢٧", progress: { done: 2, total: 2, share: 1 } },
			{ id: "c", name: "Deep", depth: 5, rollUp: rollUp(0, 0, 0, 3), progress: { done: 0, total: 0, share: 0 } },
			{ id: "d", name: "Nothing yet", depth: 0 },
		],
	}))

export const example = { title: "Worst case" }
