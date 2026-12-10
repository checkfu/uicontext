import { Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { KnowledgeFile } from "../domain/Chat.ts"
import { formatBytes } from "../domain/Upload.ts"
import { FileName } from "../FileList.ts"
import { relativeTime } from "../domain/Time.ts"
import { sx, liveRegion } from "../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, tracking, weight } from "../tokens.stylex.ts"
import { type Received, ReceiveFiles } from "../upload/Receive.ts"
import { iconStroke } from "../IconStroke.ts"
import { countLabel, labels, localeSource } from "../Locale.ts"
import { projectKnowledgeLabels } from "../locale/en/projectKnowledge.ts"

const { t } = labels(projectKnowledgeLabels)

// Project Knowledge: what an assistant reads in every chat of a project. The files people added
// (picked with Add, or dropped on the card), and the project's own instructions: how to behave and
// answer here. The app owns both: a pick or a drop asks to add (`RequestedAdd`, with the browser's
// files), × asks to remove, and Save asks to store the instructions.
//
//   ProjectKnowledge(h, { props: { files: project.files, instructions: project.instructions, now },
//     onEmit: { RequestedAdd: ({ files }) => Msg.AddedFiles({ files }), RequestedRemove: ..., RequestedInstructions: ... } })

/** How long a project's instructions can be. */
export const INSTRUCTIONS_LIMIT = 1_500

export const ProjectKnowledgeProps = /* @__PURE__ */ Schema.Struct({
	files: Schema.Array(KnowledgeFile),
	/** the project's custom instructions; empty for none */
	instructions: Schema.String,
	/** the present, ISO, for "Added 2 hours ago" */
	now: Schema.String,
	/** the card's heading: "Project knowledge" by default */
	label: Schema.optional(Schema.String),
	/** the id agents see this card by */
	agentId: Schema.optional(Schema.String),
	/** files on their way in, shown as a status line */
	adding: Schema.optional(Schema.Number),
})
export type ProjectKnowledgeProps = typeof ProjectKnowledgeProps.Type

const Files = /* @__PURE__ */ Schema.Array(Schema.instanceOf(File))

const ProjectKnowledgeMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedFiles: { files: Files },
	DroppedFiles: { files: Files },
	DraggedFilesIn: {},
	DraggedFilesOut: {},
	ClickedEditInstructions: {},
	ChangedInstructionsDraft: { draft: Schema.String },
	SubmittedInstructions: { instructions: Schema.String },
	ClickedCancelInstructions: {},
	ClickedRemoveFile: { id: Schema.String },
})

export const ProjectKnowledgeEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** files picked or dropped, to add to the project */
	RequestedAdd: { files: Files },
	RequestedRemove: { id: Schema.String },
	/** store these as the project's instructions; empty clears them */
	RequestedInstructions: { instructions: Schema.String },
})

const ProjectKnowledgeModel = /* @__PURE__ */ Schema.Struct({
	dropping: Schema.Boolean,
	/** the instructions being written, or null */
	draft: Schema.NullOr(Schema.String),
})
type ProjectKnowledgeModel = typeof ProjectKnowledgeModel.Type

const ProjectKnowledgeAgent = Agent.contract({
	component: "ProjectKnowledge",
	message: ProjectKnowledgeMessage,
	id: (props: ProjectKnowledgeProps) => props.agentId ?? "project-knowledge",
	label: (_model: ProjectKnowledgeModel, props) => props.label ?? "Project knowledge",
	snapshot: {
		schema: Schema.Struct({ files: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })), instructions: Schema.String }),
		from: (_model, props) => ({ files: props.files.map((f) => ({ id: f.id, name: f.name })), instructions: props.instructions }),
	},
	actions: {
		SubmittedInstructions: {
			description: "Set the project's custom instructions: how the assistant should behave and answer in this project. Empty clears them.",
			check: (_model, _props, m: { readonly instructions: string }) =>
				m.instructions.length > INSTRUCTIONS_LIMIT ? `Instructions can be up to ${INSTRUCTIONS_LIMIT.toLocaleString("en-US")} characters.` : undefined,
		},
		ClickedRemoveFile: {
			description: "Remove a file from the project, by id",
			consequential: () => true,
			check: (_model, props, m: { readonly id: string }) => (props.files.some((f) => f.id === m.id) ? undefined : `No file ${m.id}.`),
		},
	},
})

/** "PDF", "DOCX": a file's kind as its badge says it. */
export const fileKind = (name: string, type?: string) =>
	(/\.([a-z0-9]{1,5})$/iu.exec(name)?.[1] ?? type?.split("/")[1] ?? "file").slice(0, 4).toUpperCase()

/** "1.2 MB" */
/** A file's size as people read it: "46 MB", "1.2 GB". */
export const fileSize = (bytes: number) => formatBytes(bytes)

const styles = stylex.create({
	card: {
		position: "relative",
		display: "flex",
		flexDirection: "column",
		gap: space.lg,
		boxSizing: "border-box",
		minWidth: 0,
		padding: space.xl,
		borderRadius: `calc(${corner.card} + 4px)`,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
	head: { display: "flex", alignItems: "center", gap: space.md, minHeight: 32 },
	title: { flexGrow: 1, margin: 0, fontSize: font.lg, fontWeight: weight.semibold, letterSpacing: tracking.title },
	file: { position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" },
	add: { gap: space.xs },
	// "+ Set custom instructions": a dashed row that invites, not a field
	set: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		width: "100%",
		minHeight: 44,
		paddingInline: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.lineStrong,
		borderRadius: corner.card,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		textAlign: "start",
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	setHint: { color: color.faint, fontWeight: weight.regular },
	instructions: {
		display: "flex",
		flexDirection: "column",
		gap: space.xs,
		padding: space.lg,
		borderRadius: corner.card,
		backgroundColor: color.raised,
	},
	instructionsHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted },
	instructionsText: {
		margin: 0,
		fontSize: font.sm,
		lineHeight: leading.body,
		color: color.fg,
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
		display: "-webkit-box",
		WebkitLineClamp: 4,
		WebkitBoxOrient: "vertical",
		overflow: "hidden",
	},
	editor: { display: "flex", flexDirection: "column", gap: space.sm },
	field: {
		boxSizing: "border-box",
		width: "100%",
		minHeight: 120,
		maxHeight: 320,
		padding: space.md,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.lineStrong, ":focus": color.controlLine },
		borderRadius: corner.control,
		resize: "vertical",
		fieldSizing: "content",
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		lineHeight: leading.body,
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::placeholder": { color: color.faint },
	},
	editorBar: { display: "flex", alignItems: "center", gap: space.sm },
	counter: { flexGrow: 1, color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	over: { color: color.danger },
	files: { display: "flex", flexDirection: "column", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	row: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		minWidth: 0,
		paddingBlock: space.sm,
		paddingInline: space.sm,
		marginInline: `calc(-1 * ${space.sm})`,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
	},
	badge: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: 36,
		height: 44,
		borderRadius: corner.tag,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}`,
		backgroundColor: color.panel,
		color: color.muted,
		fontSize: font.xxs,
		fontWeight: weight.bold,
		letterSpacing: tracking.label,
	},
	pdf: { color: color.danger },
	doc: { color: color.info },
	sheet: { color: color.success },
	fileText: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	fileName: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	fileMeta: { fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	remove: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } },
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.danger } },
		cursor: "pointer",
		opacity: { default: 0, ":focus-visible": 1, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, "@media (hover: none)": 1 },
		transitionProperty: "opacity",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	empty: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	status: { margin: 0, color: color.muted, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	// files dragged over the card: the card says what a drop does
	drop: {
		position: "absolute",
		inset: 0,
		zIndex: 1,
		display: "flex",
		flexDirection: "column",
		alignItems: "center",
		justifyContent: "center",
		gap: space.sm,
		padding: space.xl,
		borderRadius: `calc(${corner.card} + 4px)`,
		borderWidth: 2,
		borderStyle: "solid",
		borderColor: color.info,
		backgroundColor: `color-mix(in srgb, ${color.info} 8%, ${color.panel})`,
		textAlign: "center",
		pointerEvents: "none",
	},
	dropTitle: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold },
	dropHint: { margin: 0, maxWidth: "24rem", color: color.muted, fontSize: font.sm },
})

const icon = <M>(h: Html.H<M>, d: string, size = 16) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: String(size), height: String(size), fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
	)

const InstructionsField = /* @__PURE__ */ Html.ref("ProjectKnowledge.instructions", "textarea")
const silent = () => Component.noop

const received = (r: Received) =>
	r._tag === "Over"
		? r.where === "none" ? ProjectKnowledgeMessage.DraggedFilesOut() : ProjectKnowledgeMessage.DraggedFilesIn()
		: ProjectKnowledgeMessage.DroppedFiles({ files: r.files })

/** The files and instructions an assistant reads in every chat of a project. */
export const ProjectKnowledge = /* @__PURE__ */ Html.component({
	name: "ProjectKnowledge",
	props: ProjectKnowledgeProps,
	model: ProjectKnowledgeModel,
	message: ProjectKnowledgeMessage,
	events: ProjectKnowledgeEvents,
	reads: { locale: localeSource },
	restore: () => ({ dropping: false, draft: null }),
}).make({
	init: () => ({ dropping: false, draft: null }),
	subscriptions: ($) => [ProjectKnowledgeAgent($)],
	update: {
		PickedFiles: ($, { files }) => (files.length === 0 ? $.model : $.emit(ProjectKnowledgeEvents.RequestedAdd({ files }))),
		DroppedFiles: ($, { files }) => (files.length === 0 ? $.evolve({ dropping: false }) : $.evolve({ dropping: false }).emit(ProjectKnowledgeEvents.RequestedAdd({ files }))),
		DraggedFilesIn: ($) => $.evolve({ dropping: true }),
		DraggedFilesOut: ($) => $.evolve({ dropping: false }),
		ClickedEditInstructions: ($) => $.evolve({ draft: $.props.instructions }).run(HtmlCommand.focus(InstructionsField, silent)),
		ChangedInstructionsDraft: ($, { draft }) => $.evolve({ draft }),
		SubmittedInstructions: ($, { instructions }) => {
			const text = instructions.trim()
			if (text.length > INSTRUCTIONS_LIMIT) return $.model
			return text === $.props.instructions.trim()
				? $.evolve({ draft: null })
				: $.evolve({ draft: null }).emit(ProjectKnowledgeEvents.RequestedInstructions({ instructions: text }))
		},
		ClickedCancelInstructions: ($) => $.evolve({ draft: null }),
		ClickedRemoveFile: ($, { id }) => ($.props.files.some((f) => f.id === id) ? $.emit(ProjectKnowledgeEvents.RequestedRemove({ id })) : $.model),
	},
	view: (h, model) => {
		const p = h.props
		const label = p.label ?? "Project knowledge"
		const bytes = p.files.reduce((n, f) => n + f.size, 0)
		const draft = model.draft
		const over = draft !== null && draft.trim().length > INSTRUCTIONS_LIMIT
		return h.section
			.attrs({ "aria-label": label, ...sx(styles.card) })
			.onMount(ReceiveFiles({ page: false, disabled: false }).pipe(Mount.map(received)))
			.children(
				h.header.attrs(sx(styles.head)).children(
					h.h2.attrs(sx(styles.title)).children(label),
					h.label.attrs(sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), styles.add)).children(
						icon(h, "M8 10.5V2.5M4.75 5.75 8 2.5l3.25 3.25M3 10v3.5h10V10", 14),
						t(h, "projectKnowledge.add"),
						h.input
							.attrs({ type: "file", multiple: "", "aria-label": t(h, "projectKnowledge.addFilesToLabel", { label: label.toLowerCase() }), ...sx(styles.file) })
							.on("change", ({ files }) => ProjectKnowledgeMessage.PickedFiles({ files })),
					),
				),
				draft !== null
					? h.form
						.key("editor")
						.attrs({ "aria-label": t(h, "projectKnowledge.customInstructions"), ...sx(styles.editor) })
						.on("submit", ProjectKnowledgeMessage.SubmittedInstructions({ instructions: draft }))
						.children(
							h.textarea
								.ref(InstructionsField)
								.attrs({
									"aria-label": t(h, "projectKnowledge.customInstructions"),
									"aria-invalid": over ? "true" : undefined,
									placeholder: t(h, "projectKnowledge.howShouldTheAssistant"),
									...sx(styles.field),
								})
								.value(draft)
								.on("input", ({ value }) => ProjectKnowledgeMessage.ChangedInstructionsDraft({ draft: value }))
								.on("keydown", ({ key }) => (key === "Escape" ? ProjectKnowledgeMessage.ClickedCancelInstructions() : undefined)),
							h.div.attrs(sx(styles.editorBar)).children(
								h.span.attrs({ "aria-live": "polite", ...sx(styles.counter, over && styles.over) }).children(
									`${draft.trim().length.toLocaleString("en-US")} / ${INSTRUCTIONS_LIMIT.toLocaleString("en-US")}`,
								),
								h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", ProjectKnowledgeMessage.ClickedCancelInstructions()).children(t(h, "projectKnowledge.cancel")),
								h.button.attrs({ type: "submit", ...sx(...buttonStyle({ size: "sm", emphasis: "solid", tone: "accent" })) }).disabled(over).children(t(h, "projectKnowledge.save")),
							),
						)
					: p.instructions.trim() === ""
						? h.button
							.key("set")
							.attrs({ type: "button", title: t(h, "projectKnowledge.howTheAssistantShould"), ...sx(styles.set) })
							.on("click", ProjectKnowledgeMessage.ClickedEditInstructions())
							.children(icon(h, "M8 3.5v9M3.5 8h9", 14), t(h, "projectKnowledge.setCustomInstructions"), h.span.attrs(sx(styles.setHint)).children(t(h, "projectKnowledge.optional")))
						: h.div.key("instructions").attrs(sx(styles.instructions)).children(
							h.div.attrs(sx(styles.instructionsHead)).children(
								t(h, "projectKnowledge.instructions"),
								h.button.attrs({ type: "button", "aria-label": t(h, "projectKnowledge.editCustomInstructions"), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", ProjectKnowledgeMessage.ClickedEditInstructions()).children(t(h, "projectKnowledge.edit")),
							),
							h.p.attrs(sx(styles.instructionsText)).children(p.instructions),
						),
				p.files.length === 0
					? h.p.key("empty").attrs(sx(styles.empty)).children(t(h, "projectKnowledge.noFilesYetAdd"))
					: h.ul.key("files").attrs({ "aria-label": t(h, "projectKnowledge.files"), ...sx(styles.files) }).children(
						...p.files.map((f) => {
							const kind = fileKind(f.name, f.type)
							return h.li.key(f.id).attrs(sx(styles.row, stylex.defaultMarker())).children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.badge, kind === "PDF" && styles.pdf, (kind === "DOC" || kind === "DOCX") && styles.doc, (kind === "CSV" || kind === "XLSX") && styles.sheet) }).children(kind),
								h.span.attrs(sx(styles.fileText)).children(
									// cut in the middle at whatever width the card has, so the version and extension stay
									FileName(h, f.name, styles.fileName),
									h.span.attrs(sx(styles.fileMeta)).children(t(h, "projectKnowledge.filesizeAddedRelativetime", { fileSize: fileSize(f.size), relativeTime: relativeTime(f.addedAt, p.now) })),
								),
								h.button
									.attrs({ type: "button", "aria-label": t(h, "projectKnowledge.removeName", { name: f.name }), title: t(h, "projectKnowledge.remove"), ...sx(styles.remove) })
									.on("click", ProjectKnowledgeMessage.ClickedRemoveFile({ id: f.id }))
									.children(icon(h, "M4.5 4.5l7 7m0-7-7 7", 14)),
							)
						}),
					),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.status) }).children(
					(p.files.length > 0 || (p.adding ?? 0) > 0) ? (p.adding ?? 0) > 0 ? t(h, "projectKnowledge.addingFormatcount", { formatCount: countLabel(h, p.adding ?? 0, "file") }) : `${countLabel(h, p.files.length, "file")} · ${fileSize(bytes)}` : null,
				),
				model.dropping && h.div.key("drop").attrs({ "aria-hidden": "true", ...sx(styles.drop) }).children(
					h.p.attrs(sx(styles.dropTitle)).children(t(h, "projectKnowledge.addToLabel", { label: label.toLowerCase() })),
					h.p.attrs(sx(styles.dropHint)).children(t(h, "projectKnowledge.theAssistantReadsThese")),
				),
			)
	},
})
