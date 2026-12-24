import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Badge } from "../../../../src/Badge.ts"
import { Button } from "../../../../src/Button.ts"
import { PageHeader } from "../../../../src/PageHeader.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, density, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	frame: { inlineSize: "min(100%, 44rem)" },
	crumbs: { display: "flex", alignItems: "center", gap: space.xs, fontSize: font.sm, color: color.muted },
	link: { color: "inherit", display: { default: null, "@media (pointer: coarse)": "inline-flex" }, alignItems: "center", minBlockSize: { default: null, "@media (pointer: coarse)": density.control } },
	facts: { margin: 0, display: "flex", flexWrap: "wrap", columnGap: space.lg, rowGap: space.xxs, fontSize: font.sm, color: color.muted },
})

export const WorkflowHeader = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		PageHeader(h, {
			title: "Invoice sync",
			breadcrumb: h.div.attrs(sx(styles.crumbs)).children(
				h.a.attrs({ href: "#workflows", ...sx(styles.link) }).children("Workflows"),
				h.span.attr("aria-hidden", "true").children("/"),
				h.span.children("Finance"),
			),
			accessory: Badge(h, { tone: "success", dot: true, emphasis: "outline" }).children("Live"),
			metadata: h.p.attrs(sx(styles.facts)).children(h.span.children("Owner Maya Chen"), h.span.children("Runs hourly"), h.span.children("1,284 runs this month")),
			description: "Copies new invoices from the ledger into the finance workspace and flags any over 10,000.",
			actions: [Button(h).children("Run now"), Button(h, { tone: "primary" }).children("Edit workflow")],
		}),
	)

export const example = { title: "A workflow's header", uses: "badge" }
