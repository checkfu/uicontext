import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { AppFrame, FrameIcon, PageBar } from "../../../../src/AppFrame.ts"
import { Button } from "../../../../src/Button.ts"
import { EmptyState } from "../../../../src/States.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ frame: { inlineSize: "100%", blockSize: 460 } })

// an app with several sections: a rail of them at the start (a tab bar on a phone), and beside it
// the current section's own links under its name
export const Sections = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		AppFrame(h, {
			app: { name: "Northwind", mark: "N", href: "#" },
			agentId: "app-frame-sections",
			tabBar: [
				{ id: "home", label: "Home", href: "#home", icon: "inbox" },
				{ id: "code", label: "Code", href: "#code", icon: "terminal" },
				{ id: "docs", label: "Docs", href: "#docs", icon: "doc" },
				{ id: "agents", label: "Agents", href: "#agents", icon: "bot" },
			],
			currentTab: "home",
			sections: [{ items: [{ id: "issues", label: "Issues", href: "#issues", icon: "issues" }, { id: "projects", label: "Projects", href: "#projects", icon: "target" }] }],
			current: "issues",
			main: [
				PageBar(h, { trail: [{ label: "Issues" }], actions: Button(h, { emphasis: "ghost", size: "sm" }).children(FrameIcon(h, "plus"), "New issue") }),
				EmptyState(h, { title: "No issues yet", hint: "File the first one above." }),
			],
		}),
	)

export const example = { title: "Sections", stage: "fill", uses: "empty-state" } as const
