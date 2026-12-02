import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { type ArtifactAction, ArtifactCard, ArtifactViewer } from "../../../src/kit/Artifact.ts"
import { sx } from "../../../src/Sx.ts"
import { space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

// Cards in a thread, a grid of tiles, list rows, and a viewer with versions, a notice and edits.

const actions: ReadonlyArray<ArtifactAction> = [
	{ id: "share", label: "Share" },
	{ id: "download", label: "Download" },
	{ id: "pin", label: "Pin" },
	{ id: "delete", label: "Delete", consequential: true, tone: "danger" },
]

const attribution = {
	actor: { id: "a1", name: "Research agent", kind: "agent" as const },
	onBehalfOf: { id: "u1", name: "Ana", kind: "person" as const },
}

const Message = UiSchema.TaggedEnum({
	Acted: { action: Schema.String },
	ChoseVersion: { version: Schema.String },
	ClickedReset: {},
})

const styles = stylex.create({
	grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: space.md, maxWidth: 820 },
	list: { display: "flex", flexDirection: "column", maxWidth: 560 },
	viewer: { maxWidth: 820 },
})

const silent = { Opened: () => undefined, RequestedAction: () => undefined }

export const ArtifactSection = Html.component({
	name: "ArtifactSection",
	model: Schema.Struct({
		version: Schema.String,
		edits: Schema.Number,
		changed: Schema.Boolean,
		deleted: Schema.Boolean,
	}),
	message: Message,
}).make({
	init: () => ({ version: "v3", edits: 2, changed: true, deleted: false }),
	update: {
		Acted: ($, { action }) =>
			action === "save" || action === "discard"
				? $.evolve({ edits: 0 })
				: action === "reload" || action === "keep"
					? $.evolve({ changed: false })
					: action === "delete"
						? $.evolve({ deleted: true })
						: $.model,
		ChoseVersion: ($, { version }) => $.evolve({ version }),
		ClickedReset: ($) => $.evolve({ version: "v3", edits: 2, changed: true, deleted: false }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Artifacts",
			children: [
				h.span.attrs(sx(gallery.label)).children("Cards"),
				h.div.attrs(sx(gallery.column)).children(
					ArtifactCard(h, {
						key: "deck",
						props: {
							id: "gallery-deck",
							kind: "deck",
							title: "Q3 board deck",
							href: "#deck",
							detail: "12 slides",
							attribution,
							origin: { label: "From: Board prep", href: "#task" },
							actions,
							status: model.deleted ? "deleted" : "ready",
						},
						onEmit: { Opened: () => undefined, RequestedAction: ({ action }) => Message.Acted({ action }) },
					}),
					ArtifactCard(h, {
						key: "model",
						props: {
							id: "gallery-model",
							kind: "spreadsheet",
							title: "Pricing model",
							status: "generating",
							progress: 0.6,
							detail: "Sourcing numbers",
						},
						onEmit: silent,
					}),
					ArtifactCard(h, {
						key: "pr",
						props: {
							id: "gallery-pr",
							kind: "pull-request",
							title: "Fix EU card checkout",
							href: "#pr",
							detail: "acme/api #482 · open",
							actions: actions.slice(0, 1),
						},
						onEmit: silent,
					}),
					ArtifactCard(h, {
						key: "image",
						props: {
							id: "gallery-image",
							kind: "image",
							title: "Launch banner",
							status: "blocked",
							notice: "Blocked by content rules: a real person's likeness",
						},
						onEmit: silent,
					}),
				),
				h.span.attrs(sx(gallery.label)).children("Grid"),
				h.div.attrs(sx(styles.grid)).children(
					...[
						{ id: "t1", kind: "dashboard", title: "Support volume", detail: "Updated hourly" },
						{ id: "t2", kind: "document", title: "Weekly metrics", detail: "Version 3" },
						{ id: "t3", kind: "chart", title: "Churn by plan", detail: "From 4 sources" },
						{
							id: "t4",
							kind: "video",
							title: "Product walkthrough",
							detail: "About 2 minutes left",
							status: "generating" as const,
						},
					].map((t) =>
						ArtifactCard(h, {
							key: t.id,
							props: { ...t, id: `gallery-${t.id}`, layout: "tile", actions, pinned: t.id === "t1" },
							onEmit: silent,
						}),
					),
				),
				h.span.attrs(sx(gallery.label)).children("Rows"),
				h.div.attrs(sx(styles.list)).children(
					ArtifactCard(h, {
						key: "r1",
						props: {
							id: "gallery-r1",
							kind: "page",
							title: "Incident report: checkout",
							href: "#page",
							layout: "row",
							detail: "Watching for comments",
							origin: { label: "#ops thread" },
						},
						onEmit: silent,
					}),
					ArtifactCard(h, {
						key: "r2",
						props: {
							id: "gallery-r2",
							kind: "page",
							title: "Draft FAQ",
							layout: "row",
							status: "deleted",
							detail: "Deleted yesterday",
						},
						onEmit: silent,
					}),
				),
				h.span.attrs(sx(gallery.label)).children("Viewer"),
				h.div.attrs(sx(styles.viewer)).children(
					ArtifactViewer(h, {
						key: "viewer",
						props: {
							id: "gallery-viewer",
							kind: "document",
							title: "Weekly metrics",
							detail: "Edited by you",
							versions: [
								{ id: "v1", label: "Version 1" },
								{ id: "v2", label: "Version 2" },
								{ id: "v3", label: "Version 3" },
							],
							version: model.version,
							actions: [
								{ id: "edit", label: "Edit", tone: "accent" },
								{ id: "share", label: "Share" },
								{ id: "download", label: "Download" },
								...actions.slice(2),
							],
							notice: model.changed
								? {
										tone: "warning",
										text: "An agent updated this while you were editing.",
										actions: [
											{ id: "reload", label: "Reload" },
											{ id: "keep", label: "Keep editing" },
										],
									}
								: undefined,
							content: {
								_tag: "Markdown",
								text: "## This week\n\nRevenue grew **12%** to $1.4M. Support tickets fell to 312, the lowest since March.\n\n- New customers: 48\n- Churned: 3",
							},
							pendingEdits: model.edits,
							attribution,
							origin: { label: "From: Monday metrics run", href: "#run" },
						},
						onEmit: {
							RequestedAction: ({ action }) => Message.Acted({ action }),
							ChoseVersion: ({ version }) => Message.ChoseVersion({ version }),
						},
					}),
				),
				h.div
					.attrs(sx(gallery.row))
					.children(h.button.attrs({ type: "button" }).on("click", Message.ClickedReset()).children("Reset")),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
