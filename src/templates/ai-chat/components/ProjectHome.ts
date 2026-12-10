import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { ProjectKnowledge } from "../../../chat/ProjectKnowledge.ts"
import { formatAge } from "../../../domain/Time.ts"
import { QueryView } from "../../../QueryView.ts"
import { EmptyState } from "../../../States.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, leading, space, stroke, tracking, weight } from "../../../tokens.stylex.ts"
import { FrameIcon } from "../../../AppFrame.ts"
import { ProjectsTag } from "../domain/Chat.ts"
import { GetProject } from "../queries/GetProject.ts"
import { ListChats } from "../queries/ListChats.ts"
import { ReloadChats } from "../queries/ReloadChats.ts"
import { chatHref, homeHref } from "../routes.ts"
import { Chats, ChatsLive } from "../services/Chats.ts"
import { chatType } from "./typography.ts"
import { formatNumber } from "../../../domain/Format.ts"
import { localeSource } from "../../../Locale.ts"

// A project's home, where a new chat in it starts: its name and what it's for, the composer (the
// chat page's, passed in), the chats already in it, and its knowledge: the files and instructions
// the assistant reads in every chat here.

export const ProjectHomeMessage = UiSchema.TaggedEnum({
	RequestedAddKnowledge: { files: Schema.Array(Schema.instanceOf(File)) },
	RequestedRemoveKnowledge: { id: Schema.String },
	RequestedInstructionsKnowledge: { instructions: Schema.String },
	SucceededChange: {},
	FailedChange: { reason: Schema.String },
	ClickedDismissNotice: {},
	ClickedRetry: {},
})

const failed = (reason: string) => ProjectHomeMessage.FailedChange({ reason })

export class AddKnowledge extends Command.Service<AddKnowledge>()("ai-chat/AddKnowledge", {
	args: { project: Schema.String, files: Schema.Array(Schema.Struct({ name: Schema.String, size: Schema.Number, type: Schema.String })) },
	success: ProjectHomeMessage,
	mode: "queue",
	invalidates: () => [ProjectsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ project, files }) =>
		chats.addFiles(project, files).pipe(Effect.match({
			onSuccess: () => ProjectHomeMessage.SucceededChange(),
			onFailure: (e) => failed(e._tag === "ChatRefused" ? e.reason : "That project is gone."),
		}))))
}

export class RemoveKnowledge extends Command.Service<RemoveKnowledge>()("ai-chat/RemoveKnowledge", {
	args: { project: Schema.String, file: Schema.String },
	success: ProjectHomeMessage,
	mode: "queue",
	invalidates: () => [ProjectsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ project, file }) =>
		chats.removeFile(project, file).pipe(Effect.match({ onSuccess: () => ProjectHomeMessage.SucceededChange(), onFailure: () => failed("That file wasn't removed. Try again.") }))))
}

export class SaveInstructions extends Command.Service<SaveInstructions>()("ai-chat/SaveInstructions", {
	args: { project: Schema.String, instructions: Schema.String },
	success: ProjectHomeMessage,
	mode: "switch",
	invalidates: () => [ProjectsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ project, instructions }) =>
		chats.setInstructions(project, instructions).pipe(Effect.match({
			onSuccess: () => ProjectHomeMessage.SucceededChange(),
			onFailure: (e) => failed(e._tag === "ChatRefused" ? e.reason : "That project is gone."),
		}))))
}

const narrow = "@container (max-width: 860px)"
const styles = stylex.create({
	home: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr) minmax(280px, 340px)", [narrow]: "minmax(0, 1fr)" },
		alignItems: "start",
		gap: { default: "40px", [narrow]: space.xxl },
		boxSizing: "border-box",
		width: "100%",
		maxWidth: "68rem",
		marginInline: "auto",
		paddingBlock: { default: "40px", [narrow]: space.xl },
		paddingInline: { default: "40px", [narrow]: space.lg },
	},
	main: { display: "flex", flexDirection: "column", gap: space.xl, minWidth: 0 },
	title: { display: "flex", alignItems: "center", gap: space.md, margin: 0, fontSize: { default: 32, [narrow]: 26 }, fontWeight: weight.medium, letterSpacing: tracking.display, lineHeight: leading.title, overflowWrap: "anywhere" },
	mark: { display: "grid", placeItems: "center", flexShrink: 0, color: color.muted },
	description: { margin: 0, marginTop: `calc(-1 * ${space.md})`, color: color.muted, fontSize: font.lg, lineHeight: leading.body },
	sectionTitle: { margin: 0, color: color.muted, fontSize: font.sm, fontWeight: weight.semibold },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	chat: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: density.listRow,
		paddingInline: space.sm,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		color: color.fg,
		textDecoration: "none",
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		borderRadius: corner.tag,
	},
	chatTitle: { flexGrow: 1, minWidth: 0, fontSize: font.base, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	chatAge: { flexShrink: 0, color: color.faint, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	empty: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	notice: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, margin: 0, paddingBlock: space.sm, paddingInline: space.lg, borderRadius: corner.control, backgroundColor: color.raised, color: color.danger, fontSize: font.sm },
	dismiss: { borderWidth: 0, backgroundColor: "transparent", color: color.muted, fontFamily: "inherit", fontSize: font.sm, cursor: "pointer", textDecoration: "underline" },
	aside: { position: { default: "sticky", [narrow]: "static" }, top: space.xl, minWidth: 0 },
})

const ProjectHomeModel = Schema.Struct({ adding: Schema.Number, notice: Schema.NullOr(Schema.String) })

export const ProjectHomeNoDeps = Html.component({
	name: "ProjectHome",
	props: Schema.Struct({ project: Schema.String, now: Schema.String }),
	model: ProjectHomeModel,
	message: ProjectHomeMessage,
	reads: { locale: localeSource },
	queries: {
		project: { query: GetProject, args: ({ props }) => ({ id: props.project }) },
		list: { query: ListChats, args: () => ({}) },
	},
	slots: ["composer"],
	restore: () => ({ adding: 0, notice: null }),
}).make({
	init: () => ({ adding: 0, notice: null }),
	update: {
		RequestedAddKnowledge: ($, { files }) => $.evolve({ adding: (n) => n + files.length, notice: null })
			.run(AddKnowledge.make({ project: $.props.project, files: files.map((f) => ({ name: f.name, size: f.size, type: f.type })) })),
		RequestedRemoveKnowledge: ($, { id }) => $.run(RemoveKnowledge.make({ project: $.props.project, file: id })),
		RequestedInstructionsKnowledge: ($, { instructions }) => $.run(SaveInstructions.make({ project: $.props.project, instructions })),
		SucceededChange: ($) => $.evolve({ adding: 0 }),
		FailedChange: ($, { reason }) => $.evolve({ adding: 0, notice: reason }),
		ClickedDismissNotice: ($) => $.evolve({ notice: null }),
		ClickedRetry: ($) => $.run(ReloadChats.make()),
	},
	view: (h, model) => {
		const result = h.queries.project
		const project = AsyncResult.getOrElse(result, () => undefined)
		if (AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "ProjectNotFound")) {
			return EmptyState(h, { headingLevel: 2, title: "This project doesn't exist", hint: "It may have been deleted, or the link is mistyped.", actions: [h.a.attrs({ href: homeHref() }).children("Start a new chat")] })
		}
		if (project === undefined) {
			return h.div.attrs(sx(styles.home)).children(QueryView(h, result, {
				label: "Loading the project",
				loading: () => SkeletonList(h, { label: "Loading the project", shape: "rows", count: 4 }),
				copy: { Unreachable: "Couldn’t load this project." },
				retry: ProjectHomeMessage.ClickedRetry(),
				ready: () => null,
			}))
		}
		const chats = (AsyncResult.getOrElse(h.queries.list, () => undefined)?.conversations ?? [])
			.filter((c) => c.project === project.id)
			.toSorted((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
		return h.div.attrs(sx(styles.home)).children(
			h.div.attrs(sx(styles.main)).children(
				h.h1.attrs(sx(styles.title, chatType.serif)).children(h.span.attrs(sx(styles.mark)).children(FrameIcon(h, "folder", 26)), project.name),
				project.description !== "" && h.p.attrs(sx(styles.description)).children(project.description),
				model.notice !== null && h.p.attrs({ role: "alert", ...sx(styles.notice) }).children(
					model.notice,
					h.button.attrs({ type: "button", ...sx(styles.dismiss) }).on("click", ProjectHomeMessage.ClickedDismissNotice()).children("Dismiss"),
				),
				h.slots.composer,
				h.section.attrs({ "aria-label": "Chats in this project" }).children(
					h.h2.attrs(sx(styles.sectionTitle)).children(chats.length === 0 ? "Chats" : `Chats · ${formatNumber(chats.length)}`),
					chats.length === 0
						? h.p.attrs(sx(styles.empty)).children("No chats here yet. Start one above; it stays in this project and reads its knowledge.")
						: h.ul.attrs(sx(styles.list)).children(
							...chats.map((c) => h.li.key(c.id).children(
								h.a.attrs({ href: chatHref(c.id), ...sx(styles.chat) }).children(
									FrameIcon(h, "chat", 15),
									h.span.attrs(sx(styles.chatTitle)).children(c.title),
									h.span.attrs(sx(styles.chatAge)).children(formatAge(c.updatedAt, h.props.now)),
								),
							)),
						),
				),
			),
			h.aside.attrs(sx(styles.aside)).children(
				ProjectKnowledge(h, {
					props: { files: project.files, instructions: project.instructions, now: h.props.now, adding: model.adding, agentId: "ai-chat-project-knowledge" },
					onEmit: {
						RequestedAdd: ({ files }) => ProjectHomeMessage.RequestedAddKnowledge({ files }),
						RequestedRemove: ({ id }) => ProjectHomeMessage.RequestedRemoveKnowledge({ id }),
						RequestedInstructions: ({ instructions }) => ProjectHomeMessage.RequestedInstructionsKnowledge({ instructions }),
					},
				}),
			),
		)
	},
})

export const ProjectHome = ProjectHomeNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetProject.layer, ListChats.layer, AddKnowledge.layer, RemoveKnowledge.layer, SaveInstructions.layer).pipe(Layer.provide(ChatsLive)),
))

