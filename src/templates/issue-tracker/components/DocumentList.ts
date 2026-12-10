import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../Button.ts"
import { Input } from "../../../FormControls.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, corner, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { DocumentHome, documentsIn, titleProblem } from "../domain/Documents.ts"
import { personName } from "../domain/Workspace.ts"
import { ListDocuments } from "../queries/Documents.ts"
import { documentHref, IssueTrackerRoute } from "../routes.ts"
import { IssuesLive } from "../services/Issues.ts"
import { CreateDocument, TrashDocument } from "../writes.ts"
import { ago } from "./ago.ts"

// The documents of a project, an issue or a team: newest edit first, with who changed each last and
// when, and a field to start a new one, which opens it. Those in the trash fold away below, each
// with Restore.
//
//   DocumentList(h, { key: `docs:${id}`, props: { home: { _tag: "Project", project: id }, now } })

export const DocumentListMessage = UiSchema.TaggedEnum({
	ClickedNew: {},
	EditedTitle: { title: Schema.String },
	SubmittedNew: {},
	CanceledNew: {},
	SucceededCreate: { id: Schema.String },
	ClickedRestore: { id: Schema.String },
	Failed: { reason: Schema.String },
	Settled: {},
})

const styles = stylex.create({
	section: { display: "grid", gap: space.sm },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	list: { display: "grid", margin: 0, padding: 0, listStyle: "none", borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, overflow: "hidden" },
	row: { borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line },
	link: {
		display: "grid", gridTemplateColumns: "20px minmax(0, 1fr) auto", alignItems: "center", gap: space.sm, paddingBlock: space.sm, paddingInline: space.md,
		color: color.fg, textDecoration: "none", fontSize: font.sm,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":active": color.hover },
		transitionProperty: "background-color", transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	icon: { textAlign: "center", color: color.muted },
	name: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: weight.medium },
	meta: { color: color.muted, fontSize: font.xs, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	empty: { margin: 0, color: color.muted, fontSize: font.sm },
	form: { display: "flex", gap: space.sm, alignItems: "center" },
	grow: { flexGrow: 1, minWidth: 0 },
	problem: { margin: 0, color: color.danger, fontSize: font.sm },
	trash: { color: color.muted, fontSize: font.sm },
	trashSummary: { cursor: "pointer", paddingBlock: space.xs },
	trashRow: { display: "flex", alignItems: "center", gap: space.sm, paddingBlock: space.xs, paddingInlineStart: space.md },
})

/** The page icon a document without its own shows. */
const DocGlyph = <M>(h: Html.H<M>) => h.svg.attrs({ viewBox: "0 0 24 24", width: "14", height: "14", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })
	.children(h.path.attrs({ d: "M14 3H6v18h12V7l-4-4Zm0 0v4h4M9 13h6m-6 4h4" }))

export const DocumentListNoDeps = Html.component({
	name: "DocumentList",
	props: Schema.Struct({ home: DocumentHome, now: Schema.String, label: Schema.optional(Schema.String) }),
	model: Schema.Struct({ title: Schema.NullOr(Schema.String), problem: Schema.NullOr(Schema.String), busy: Schema.Boolean }),
	message: DocumentListMessage,
	queries: { documents: { query: ListDocuments, args: () => ({}) } },
}).make({
	init: () => ({ title: null, problem: null, busy: false }),
	update: {
		ClickedNew: ($) => $.evolve({ title: "", problem: null }),
		EditedTitle: ($, { title }) => $.evolve({ title, problem: null }),
		CanceledNew: ($) => ($.model.busy ? $.model : $.evolve({ title: null, problem: null })),
		SubmittedNew: ($) => {
			const title = $.model.title ?? ""
			if ($.model.busy) return $.model
			const problem = titleProblem(title)
			if (problem !== null) return $.evolve({ problem })
			return $.evolve({ busy: true }).run(CreateDocument.make({ home: $.props.home, title }).pipe(Command.match({
				onSuccess: (id) => DocumentListMessage.SucceededCreate({ id }),
				onFailure: ({ reason }) => DocumentListMessage.Failed({ reason }),
			})))
		},
		// a new document opens, to write it
		SucceededCreate: ($, { id }) => $.evolve({ busy: false, title: null })
			.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Document({ params: { id } })).pipe(Command.asNoop)),
		ClickedRestore: ($, { id }) => $.run(TrashDocument.make({ id, trashed: false }).pipe(Command.match({
			onSuccess: () => DocumentListMessage.Settled(),
			onFailure: ({ reason }) => DocumentListMessage.Failed({ reason }),
		}))),
		Failed: ($, { reason }) => $.evolve({ busy: false, problem: reason }),
		Settled: ($) => $.model,
	},
	view: (h, model) => {
		const { live, trashed } = documentsIn(AsyncResult.getOrElse(h.queries.documents, () => []), h.props.home)
		const headingId = h.id("documents")
		return h.section.attrs({ "aria-labelledby": headingId, ...sx(styles.section) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h2.attrs({ id: headingId, ...sx(styles.title) }).children(h.props.label ?? "Documents"),
				model.title === null && Button(h, { size: "sm", emphasis: "ghost" }).attr("type", "button").on("click", DocumentListMessage.ClickedNew()).children("New document"),
			),
			model.title !== null && h.form.attrs({ "aria-label": "New document", novalidate: "", ...sx(styles.form) })
				.on("submit", DocumentListMessage.SubmittedNew(), { preventDefault: true })
				.on("keydown", ({ key }) => (key === "Escape" ? DocumentListMessage.CanceledNew() : undefined))
				.children(
					h.span.attrs(sx(styles.grow)).children(Input(h).attrs({ "aria-label": "Title", placeholder: "Title", maxlength: "200", autofocus: "" })
						.value(model.title).on("input", ({ value }) => DocumentListMessage.EditedTitle({ title: value }))),
					Button(h, { size: "sm" }).attr("type", "button").on("click", DocumentListMessage.CanceledNew()).children("Cancel"),
					Button(h, { size: "sm", tone: "primary" }).attrs({ type: "submit", "aria-busy": model.busy ? "true" : undefined }).children(model.busy ? "Creating…" : "Create"),
				),
			h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.problem) }).children(model.problem),
			live.length === 0
				? model.title === null && h.p.attrs(sx(styles.empty)).children("No documents yet.")
				: h.ul.attrs(sx(styles.list)).children(...live.map((d) =>
					h.li.key(d.id).attrs(sx(styles.row)).children(h.a.attrs({ href: documentHref(d.id), ...sx(styles.link) }).children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(d.icon === "" ? DocGlyph(h) : d.icon),
						h.span.attrs(sx(styles.name)).children(d.title),
						h.span.attrs(sx(styles.meta)).children(`${personName(d.updatedBy)} · ${ago(d.updatedAt, h.props.now)}`),
					)))),
			trashed.length > 0 && h.details.attrs(sx(styles.trash)).children(
				h.summary.attrs(sx(styles.trashSummary)).children(`In the trash (${trashed.length})`),
				...trashed.map((d) => h.div.key(d.id).attrs(sx(styles.trashRow)).children(
					h.span.attrs(sx(styles.grow)).children(d.title),
					Button(h, { size: "sm", emphasis: "ghost" }).attrs({ type: "button", "aria-label": `Restore ${d.title}` }).on("click", DocumentListMessage.ClickedRestore({ id: d.id })).children("Restore"),
				)),
			),
		)
	},
})

export const DocumentList = DocumentListNoDeps.pipe(Component.provide(Layer.mergeAll(ListDocuments.layer, CreateDocument.layer, TrashDocument.layer).pipe(Layer.provide(IssuesLive))))
