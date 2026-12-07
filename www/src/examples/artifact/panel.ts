import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ArtifactLink, ArtifactPanel } from "../../../../src/Artifact.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Open beside the chat",
	description: "The card in a reply opens the panel: Preview runs the page in a sandbox, Code shows it as written, and the arrows step through its versions.",
	order: 2,
}

const page = (heading: string, dark: boolean) => `<!doctype html>
<html><body style="margin:0;padding:32px;font:16px/1.5 system-ui;background:${dark ? "#14110f" : "#fbf8f4"};color:${dark ? "#f4efe9" : "#221c17"}">
  <h1 style="font:600 36px/1.1 Georgia,serif;margin:0 0 12px">${heading}</h1>
  <p>Pick a plan, skip a month whenever you like, and cancel in two clicks.</p>
  <a href="#" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#b4532a;color:#fff;text-decoration:none">See the plans</a>
</body></html>
`
const versions = [page("Coffee, delivered when you need it", false), page("Coffee, delivered when you need it", true)]

const Message = UiSchema.TaggedEnum({
	ClickedCard: {},
	RequestedView: { view: Schema.Literals(["preview", "code"]) },
	PickedVersion: { version: Schema.String },
	RequestedClose: {},
})

const styles = stylex.create({ frame: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.lg, width: "min(100%, 40rem)" }, panel: { height: 420 } })

export const ArtifactPanelDemo = Html.component({
	name: "ArtifactPanelDemo",
	model: Schema.Struct({ open: Schema.Boolean, view: Schema.Literals(["preview", "code"]), version: Schema.String }),
	message: Message,
}).make({
	init: () => ({ open: true, view: "preview", version: "2" }),
	update: {
		ClickedCard: ($) => $.evolve({ open: (open) => !open }),
		RequestedView: ($, { view }) => $.evolve({ view }),
		PickedVersion: ($, { version }) => $.evolve({ version }),
		RequestedClose: ($) => $.evolve({ open: false }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			ArtifactLink(h, { kind: "page", title: "Morning Ritual landing page", detail: "Web page · Version 2", open: model.open, onOpen: Message.ClickedCard() }),
			model.open && h.div.attrs(sx(styles.panel)).children(
				ArtifactPanel(h, {
					props: {
						id: "landing",
						kind: "page",
						title: "Morning Ritual landing page",
						language: "html",
						source: versions[Number(model.version) - 1] ?? versions[1]!,
						view: model.view,
						versions: [{ id: "1", label: "v1" }, { id: "2", label: "v2" }],
						version: model.version,
						editedAt: "2026-12-01T09:58:00Z",
						now: "2026-12-01T10:00:00Z",
					},
					onEmit: {
						RequestedView: ({ view }) => Message.RequestedView({ view }),
						RequestedPickVersion: ({ version }) => Message.PickedVersion({ version }),
						RequestedClose: () => Message.RequestedClose(),
					},
				}),
			),
		),
})
