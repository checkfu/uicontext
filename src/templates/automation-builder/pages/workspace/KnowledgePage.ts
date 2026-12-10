import { Command, Component, UiSchema } from "effect/ui"
import { EmptyState } from "../../../../States.ts"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { Button } from "../../../../Button.ts"
import { formatBytes } from "../../../../domain/Upload.ts"
import { only } from "../../../../Emit.ts"
import { FileName, KindTile } from "../../../../FileList.ts"
import { InlineNotice } from "../../../../InlineNotice.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SettingsBody, SettingsSection } from "../../../../Settings.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke } from "../../../../tokens.stylex.ts"
import { Dropzone } from "../../../../upload/Dropzone.ts"
import { since } from "../../../shared/clock.ts"
import { knowledgeAccept, MAX_FILES, readsLabel } from "../../domain/Knowledge.ts"
import { AddKnowledge, ListKnowledge, RemoveKnowledge } from "../../queries/Knowledge.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { homeHref, SIDEBAR } from "../../routes.ts"
import { WorkflowsLive } from "../../services/Workflows.ts"

// `/knowledge`: the files AI steps answer from. Drop or choose files to keep them; an AI step's
// "Knowledge files" choice reads the passages that bear on its data each run, as you. Nothing is
// copied into run history.

export const KnowledgePageMessage = UiSchema.TaggedEnum({
	PickedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
	ClickedRemove: { id: Schema.String, name: Schema.String },
	Done: { said: Schema.String },
	Refused: { reason: Schema.String },
	ClickedRetry: {},
})

const settle = (said: string) => Command.match({
	onSuccess: () => KnowledgePageMessage.Done({ said }),
	onFailure: ({ reason }: { readonly reason: string }) => KnowledgePageMessage.Refused({ reason }),
})

export const KnowledgePageNoDeps = Html.component({
	name: "KnowledgePage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ busy: Schema.Boolean, said: Schema.NullOr(Schema.Struct({ tone: Schema.Literals(["info", "danger"]), text: Schema.String })) }),
	message: KnowledgePageMessage,
	queries: { files: { query: ListKnowledge, args: () => ({}) } },
	restore: () => ({ busy: false, said: null }),
}).make({
	init: () => ({ busy: false, said: null }),
	update: {
		PickedFiles: ($, { files }) => $.evolve({ busy: true, said: null })
			.run(AddKnowledge.make({ files: files.map((f) => ({ name: f.name, size: f.size })) }).pipe(settle(files.length === 1 ? "Added 1 file." : `Added ${files.length} files.`))),
		ClickedRemove: ($, { id, name }) => $.evolve({ busy: true, said: null }).run(RemoveKnowledge.make({ id }).pipe(settle(`Removed ${name.length > 32 ? `${name.slice(0, 31)}…` : name}.`))),
		Done: ($, { said }) => $.evolve({ busy: false, said: { tone: "info", text: said } }),
		Refused: ($, { reason }) => $.evolve({ busy: false, said: { tone: "danger", text: reason } }),
		ClickedRetry: ($) => $.run(ReloadWorkflows.make()),
	},
	view: (h, model) =>
		h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: homeHref() }, { label: "Knowledge files" }] }),
			// the title and what the page is for show at once; the rest loads under them
			h.div.attrs(sx(styles.scroll)).children(SettingsBody(h, {
				title: "Knowledge files",
				lead: "AI steps answer from these when their “Knowledge files” choice is set. Each run reads only the passages that bear on its data, as you; nothing is copied into run history.",
				children: QueryView(h, h.queries.files, {
					label: "Loading your files",
					loading: () => SkeletonList(h, { label: "Loading your files", shape: "rows", count: 3 }),
					copy: { Unreachable: "Couldn’t load your files." },
					retry: KnowledgePageMessage.ClickedRetry(),
					ready: (files) => [
						Dropzone(h, {
							key: "add",
							props: {
								label: "Add knowledge files",
								prompt: model.busy ? "Saving…" : "Drop files here, or choose them",
								accept: knowledgeAccept,
								count: files.length,
								disabledReason: model.busy ? "Saving…" : null,
							},
							onEmit: only({ RequestedPick: ({ files }) => KnowledgePageMessage.PickedFiles({ files: [...files] }) }),
						}),
						SettingsSection(h, {
							title: "Your files",
							description: `${files.length} of ${MAX_FILES}. Up to 5 MB each.`,
							// beside the heading and always there, so a result never moves the list
							aside: InlineNotice(h, {
								tone: model.said === null ? "neutral" : model.said.tone === "danger" ? "danger" : "success",
								text: model.said?.text ?? "",
								size: "sm",
								style: styles.said,
							}),
							card: false,
							children: files.length === 0
								? EmptyState(h, { title: "No files yet", hint: "Add one above, then pick it on an AI step.", density: "compact" })
								: h.ul.attrs({ "aria-label": "Your knowledge files", ...sx(styles.list) }).children(files.map((file) =>
									h.li.key(file.id).attrs(sx(styles.row)).children(
										KindTile(h, file.name),
										h.div.attrs(sx(styles.text)).children(
											FileName(h, file.name),
											h.span.attrs(sx(styles.meta)).children(`${formatBytes(file.size)} · Added ${since(file.added, h.props.now)} · ${readsLabel(file.reads)}`),
										),
										Button(h, { tone: "danger", emphasis: "ghost", size: "sm" })
											.attrs({ "aria-label": `Remove ${file.name}` })
											.disabled(model.busy)
											.on("click", KnowledgePageMessage.ClickedRemove({ id: file.id, name: file.name }))
											.children("Remove"),
									))),
						}),
					],
				}),
			})),
		),
})

const styles = stylex.create({
	scroll: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", containerType: "inline-size" },
	// on a narrow page it takes its own line, kept even while empty, so the list never moves
	said: { marginInlineStart: "auto", flexBasis: { default: "auto", "@container (max-width: 560px)": "100%" } },
	list: {
		listStyle: "none", margin: 0, padding: 0, display: "grid",
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, overflow: "hidden",
	},
	row: {
		display: "flex", alignItems: "center", gap: space.md, minWidth: 0, paddingBlock: space.sm, paddingInline: space.md,
		borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line,
	},
	text: { display: "grid", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	meta: { fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
})

export const KnowledgePage = KnowledgePageNoDeps.pipe(Component.provide(Layer.mergeAll(ListKnowledge.layer, AddKnowledge.layer, RemoveKnowledge.layer).pipe(Layer.provide(WorkflowsLive))))
