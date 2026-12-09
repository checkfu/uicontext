import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { BrowserPanel } from "../../../Browser.ts"
import { EmptyState } from "../../../States.ts"
import { sx } from "../../../Sx.ts"
import { color } from "../../../tokens.stylex.ts"
import type { Workspace } from "../domain/Workspace.ts"

// The workspace's dev server, as the agent last saw it. A real runner streams the page or a
// screenshot; the sample shows a drawing of it.

const styles = stylex.create({
	page: { display: "block", inlineSize: "100%", blockSize: "auto", backgroundColor: color.app },
})

export const BrowserPreview = <M>(h: Html.H<M>, o: { readonly workspace: Workspace }) => {
	const preview = o.workspace.preview
	if (preview === null) return EmptyState(h, { title: "No preview yet", hint: "Run a server action (one with a port) in the Terminal pane, or let the agent open the dev server, and its page shows here." })
	return BrowserPanel(h, {
		label: "Dev server preview",
		tabs: [{ id: "dev", title: preview.title, url: preview.url, mark: { letter: "F", tone: "indigo" } }],
		current: "dev",
		children: [h.img.attrs({ src: preview.image, alt: `${preview.title} on ${preview.url}`, ...sx(styles.page) })],
	})
}
