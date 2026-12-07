import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { refused } from "../../../../src/domain/Outcome.ts"
import { PlanReview } from "../../../../src/PlanReview.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longUrl } from "../_shared/worst-data.ts"

export const example = {
	title: "Worst case",
	description: "A narrow column: a step with no place to break, German, Arabic, twenty steps, a refused approval, and plans already answered or not yours to answer.",
}

const styles = stylex.create({ frame: { display: "grid", gap: space.xl, inlineSize: "min(100%, 300px)" } })

const steps = [longUrl, germanLabel, "أعد المحاولة عند انتهاء مهلة التخزين، ثلاث مرات على الأكثر", ...Array.from({ length: 17 }, (_, i) => `Step ${i + 4}: move the ${i + 4}th handler to the new queue`)]

export const PlanReviewWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		PlanReview(h, { key: "refused", props: { id: "p1", steps, state: "proposed", can: ["answer"], outcome: refused("approve", "The workspace was archived. Restore it first.") } }),
		PlanReview(h, { key: "not-yours", props: { id: "p2", steps: steps.slice(3, 5), state: "proposed", can: [] } }),
		PlanReview(h, { key: "revised", props: { id: "p3", steps: steps.slice(3, 4), state: "revised", can: ["answer"] } }),
		PlanReview(h, { key: "empty", props: { id: "p4", steps: [], state: "approved", can: ["answer"] } }),
	)
