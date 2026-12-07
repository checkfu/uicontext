import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Delegation } from "../../../../src/Delegation.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { longTitle, longUrl } from "../_shared/worst-data.ts"

const styles = stylex.create({
	stack: { display: "grid", gap: space.xl, inlineSize: "min(100%, 32rem)" },
})

const agent = { id: "worst-agent", name: "Release Readiness and Regression Triage Assistant", kind: "agent" as const }

// a long agent name, a 30-step session with a long failure, a refused send, an answer with nowhere to break; Arabic
export const DelegationWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.stack)).children(
		Delegation(h, {
			key: "worst-long",
			props: {
				id: "worst-long",
				agent,
				can: ["delegate", "prompt", "stop"],
				session: {
					id: "s1",
					status: "running",
					now: `Reading ${longUrl}`,
					plan: Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, label: i === 0 ? longTitle : `Step ${i + 1} of the plan`, status: i < 3 ? "done" : i === 3 ? "in-progress" : "not-started" })),
					steps: Array.from({ length: 30 }, (_, i) => ({
						id: `t${i}`,
						title: `Ran check ${i + 1}`,
						status: i === 29 ? "failed" : "succeeded",
						duration: `${(i * 0.7).toFixed(1)}s`,
						...(i === 29 ? { error: `Timed out waiting for ${longUrl}` } : {}),
					})),
				},
				outcome: { _tag: "Refused", request: "x", reason: "The session ended before your message arrived." },
			},
		}),
		Delegation(h, {
			key: "worst-done",
			props: {
				id: "worst-done",
				agent,
				can: [],
				session: { id: "s2", status: "succeeded", plan: [], steps: [], answer: longUrl.repeat(3) },
			},
		}),
		h.div.attrs({ dir: "rtl", lang: "ar" }).children(
			Delegation(h, {
				key: "worst-rtl",
				props: {
					id: "worst-rtl",
					agent: { id: "a", name: "المساعد", kind: "agent" },
					can: ["delegate"],
					session: { id: "s3", status: "failed", plan: [], steps: [{ id: "t1", title: "شغّل الاختبارات", status: "failed", error: "فشل اختباران" }], answer: "توقف بسبب خطأ في الاختبارات." },
				},
			}),
		),
	)

export const example = { title: "Worst case" }
