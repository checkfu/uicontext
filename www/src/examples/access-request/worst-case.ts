import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { AccessRequest } from "../../../../src/AccessRequest.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({
	frame: { inlineSize: "min(100%, 18rem)" },
})

// a narrow column, long role names, and a refusal
export const AccessRequestWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		AccessRequest(h, {
			props: {
				roles: [
					{ value: "view", label: "Can view and download attachments" },
					{ value: "edit", label: "Can edit, share and move to another teamspace" },
				],
				status: "declined",
				refusal: "Requests to this teamspace are turned off by your workspace’s administrators until the audit closes.",
			},
		}),
	)
export const example = { title: "Worst case" }
