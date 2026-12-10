import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ArtifactCard, ArtifactViewer } from "../../../../src/Artifact.ts"
import { Sheet } from "../../../../src/Sheet.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, leading, space } from "../../../../src/tokens.stylex.ts"
import { artifacts, forge } from "./artifacts.ts"
import { only } from "../../../../src/Emit.ts"

const styles = stylex.create({
	reply: { display: "grid", gap: space.md, inlineSize: "min(100%, 30rem)" },
	text: { margin: 0, fontSize: font.base, lineHeight: leading.body, color: color.fg },
})

const Message = UiSchema.TaggedEnum({
	OpenedArtifact: { id: Schema.String },
	ClosedViewer: {},
	PickedVersion: { version: Schema.String },
})

export const AgentDeliverables = Html.component({
	name: "AgentDeliverables",
	model: Schema.Struct({ open: Schema.NullOr(Schema.String), version: Schema.String }),
	message: Message,
}).make({
	init: () => ({ open: null, version: "v2" }),
	update: {
		OpenedArtifact: ($, { id }) => $.evolve({ open: id }),
		ClosedViewer: ($) => $.evolve({ open: null }),
		PickedVersion: ($, { version }) => $.evolve({ version }),
	},
	view: (h, { open, version }) => {
		const shown = artifacts.find((a) => a.id === open)
		return h.div.attrs(sx(styles.reply)).children(
			h.p.attrs(sx(styles.text)).children(`${forge.name}: Done. The retry fix and its test are ready to review.`),
			...artifacts.map((a) =>
				ArtifactCard(h, {
					key: a.id,
					props: { agentId: `artifact-demo:${a.id}`, id: a.id, kind: a.kind, title: a.title, detail: a.detail, origin: { label: "Session: checkout retries" }, actions: [{ id: "download", label: "Download" }] },
					// no `href`: opening asks the app, which shows the viewer
					onEmit: only({ RequestedOpen: ({ id }) => Message.OpenedArtifact({ id }) }),
				})),
			Sheet(h, {
				open: shown !== undefined,
				size: "lg",
				title: shown?.title ?? "Artifact",
				onOpenChange: () => Message.ClosedViewer(),
				children: [
					shown !== undefined && ArtifactViewer(h, {
						key: shown.id,
						props: {
							agentId: `artifact-demo-viewer:${shown.id}`,
							id: shown.id,
							kind: shown.kind,
							title: shown.title,
							detail: shown.detail,
							content: shown.content,
							...(shown.id === "patch" ? { versions: [{ id: "v2", label: "Version 2" }, { id: "v1", label: "Version 1" }], version } : {}),
							actions: [{ id: "download", label: "Download" }],
							attribution: { actor: forge },
						},
						onEmit: only({ RequestedPickVersion: ({ version }) => Message.PickedVersion({ version }) }),
					}),
				],
			}),
		)
	},
})

export const example = { title: "Open an agent's work", uses: "sheet" }
