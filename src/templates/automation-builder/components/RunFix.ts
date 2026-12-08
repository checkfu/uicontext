import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "../../../Button.ts"
import type { RunSummary } from "../../../domain/Run.ts"
import { only } from "../../../Emit.ts"
import { Suggest } from "../../../Suggest.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space, weight } from "../../../tokens.stylex.ts"
import { appOf } from "../domain/Apps.ts"
import { assistant, findStep, fixFor, type RunFix as Fix, type Step } from "../domain/Workflow.ts"
import { fixChange, fixProps } from "../fixCard.ts"

// Above a failed run's detail, in a workflow's runs and in the run history: the assistant's
// explanation and fix as a suggestion card, the field a change sets shown before and after. When the
// assistant isn't watching, a line offers to turn it on.

const styles = stylex.create({
	change: { display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: space.xs, margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	before: { color: color.muted, textDecorationLine: "line-through" },
	after: { color: color.fg, fontWeight: weight.medium, textDecorationLine: "none" },
	offer: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, margin: 0, fontSize: font.sm, color: color.muted },
})

export const RunFix = <M>(h: Html.H<M>, options: {
	readonly run: RunSummary
	readonly fixes: ReadonlyArray<Fix>
	/** the workflow's steps, to name the app a reconnect signs in to */
	readonly steps: ReadonlyArray<Step>
	/** the run policy has the assistant watch; null while the workflow loads */
	readonly watching: boolean | null
	readonly onAnswer: (fix: string, answer: "accept" | "dismiss") => M
	readonly onWatch: M
}) => {
	const { run } = options
	if (run.status !== "failed" || run.test === true) return null
	const fix = fixFor(options.fixes, run)
	if (fix === undefined || fix.status === "dismissed") {
		return options.watching !== false ? null : h.p.key(`offer-${run.id}`).attrs(sx(styles.offer)).children(
			`${assistant.name} can explain failed runs and propose fixes.`,
			Button(h, { size: "sm" }).on("click", options.onWatch).children("Turn on"),
		)
	}
	const app = fix.remedy._tag === "Reconnect" ? appOf(findStep(options.steps, fix.remedy.step)?.app ?? "")?.name : undefined
	const change = fixChange(fix)
	return Suggest(h, {
		key: `fix-${fix.id}`,
		props: fixProps(fix, app),
		onEmit: only({
			RequestedAccept: () => options.onAnswer(fix.id, "accept"),
			RequestedDismiss: () => options.onAnswer(fix.id, "dismiss"),
		}),
		...(change === null ? {} : { slots: { detail: h.p.attrs(sx(styles.change)).children(
			`${change.field}:`, h.del.attrs(sx(styles.before)).children(change.before), "→", h.ins.attrs(sx(styles.after)).children(change.after),
		) } }),
	})
}
