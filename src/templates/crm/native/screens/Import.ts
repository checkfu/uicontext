import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { PickedFile } from "../../../../FilePicker.core.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { FilePicker } from "../../../../native/FilePicker.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Menu } from "../../../../native/Menu.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { parseCsv } from "../../components/csv.ts"
import { count } from "../../components/format.ts"
import { checkRows, guess, mappingProblem, Target, targets } from "../../domain/Import.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { CrmRoute } from "../../routes.ts"
import { ImportPeople } from "../../writes.ts"

// `/import` on a phone, as in the browser: choose a CSV, match each column to a person's field (its
// header picks one first), review which rows can't come in and why, then import the rest. People's
// companies are matched by name, and new ones are added.

const Step = Schema.Literals(["upload", "map", "review", "done"])

const ImportMessage = UiSchema.TaggedEnum({
	PickedFile: { file: PickedFile },
	PickedTarget: { column: Schema.Number, target: Schema.String },
	PressedContinue: {},
	PressedBack: {},
	PressedImport: {},
	SucceededImport: { created: Schema.Number, companies: Schema.Number, duplicates: Schema.Number },
	FailedImport: { reason: Schema.String },
	PressedStartOver: {},
	PressedPeople: {},
})

const ImportModel = Schema.Struct({
	step: Step,
	file: Schema.NullOr(Schema.Struct({ name: Schema.String, rows: Schema.Array(Schema.Array(Schema.String)) })),
	mapping: Schema.Array(Target),
	error: Schema.NullOr(Schema.String),
	importing: Schema.Boolean,
	result: Schema.NullOr(Schema.Struct({ created: Schema.Number, companies: Schema.Number, left: Schema.Number })),
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.lg, gap: t.space.lg, paddingBottom: t.space.xxl },
	intro: { ...t.type.body, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
	list: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row + 12, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	sample: { ...t.type.meta, color: t.color.muted },
	counts: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	big: { ...t.type.section, color: t.color.fg },
	actions: { flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: t.space.sm },
	start: { justifyContent: "flex-start" },
} as const))

const ACCEPT = [".csv", "text/csv"]

/** rows the review draws; the rest of a long file are counted */
const SHOWN = 50

export const ImportScreen = Native.component({
	name: "ImportScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: ImportModel,
	message: ImportMessage,
	reads: { theme: themeSource },
	queries: { people: { query: ListPeople, args: () => ({}) } },
}).make({
	init: () => ({ step: "upload", file: null, mapping: [], error: null, importing: false, result: null }),
	update: {
		PickedFile: ($, { file }) => {
			const rows = parseCsv(file.text ?? "")
			if (rows.length < 2) return $.evolve({ error: `${file.name} has no rows under its header.` })
			return $.evolve({ error: null, step: "map", file: { name: file.name, rows }, mapping: (rows[0] ?? []).map(guess) })
		},
		PickedTarget: ($, { column, target }) => $.evolve({ mapping: (m) => m.map((t, i) => (i === column ? (Schema.is(Target)(target) ? target : "skip") : t)), error: null }),
		PressedContinue: ($) => {
			const problem = mappingProblem($.model.mapping)
			return problem === null ? $.evolve({ step: "review", error: null }) : $.evolve({ error: problem })
		},
		PressedBack: ($) => $.evolve({ step: "map", error: null }),
		PressedImport: ($) => {
			if ($.model.file === null || $.model.importing) return $.model
			const known = new Set(AsyncResult.getOrElse($.queries.people, () => []).map((p) => p.email.toLowerCase()))
			const checked = checkRows($.model.file.rows, $.model.mapping, known)
			const ready = checked.filter((c) => c.problem === null && c.skip === null).map((c) => c.row)
			if (ready.length === 0) return $.evolve({ error: "No rows are ready to import. Fix the file and choose it again." })
			return $.evolve({ importing: true, error: null, result: { created: 0, companies: 0, left: checked.length - ready.length } })
				.run(ImportPeople.make({ rows: ready }).pipe(Command.match({
					onSuccess: (r) => ImportMessage.SucceededImport(r),
					onFailure: ({ reason }) => ImportMessage.FailedImport({ reason }),
				})))
		},
		SucceededImport: ($, r) =>
			$.evolve({ importing: false, step: "done", result: (prev) => ({ created: r.created, companies: r.companies, left: (prev?.left ?? 0) + r.duplicates }) }),
		FailedImport: ($, { reason }) => $.evolve({ importing: false, error: reason }),
		PressedStartOver: ($) => $.evolve({ step: "upload", file: null, mapping: [], error: null, result: null }),
		PressedPeople: ($) => $.run(Router.push(CrmRoute, CrmRoute.People()).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const known = new Set(AsyncResult.getOrElse(h.queries.people, () => []).map((p) => p.email.toLowerCase()))
		const file = model.file
		const header = file?.rows[0] ?? []
		const checked = file === null ? [] : checkRows(file.rows, model.mapping, known)
		const ready = checked.filter((c) => c.problem === null && c.skip === null)
		const bad = checked.filter((c) => c.problem !== null)
		const skipped = checked.filter((c) => c.skip !== null)
		// what needs fixing first; a long file shows its first rows, and counts the rest
		const shown = [...bad, ...skipped, ...ready].slice(0, SHOWN)
		const error = model.error !== null && h.text.key("error").style(s.error).prop("role", "alert").children(model.error)
		const step = () => {
			switch (model.step) {
				case "upload": return [
					h.text.key("intro").style(s.intro).children("Bring people in from a spreadsheet. Companies are matched by name, and new ones are added."),
					FilePicker(h, {
						key: "file",
						props: { label: "Choose a CSV file", accept: ACCEPT, read: "text" },
						onEmit: { Picked: ({ files }) => ImportMessage.PickedFile({ file: files[0]! }) },
					}),
					error,
				]
				case "map": return [
					h.text.key("file").style(s.meta).children(`${file?.name ?? ""} · ${count(checked.length, "row")}`),
					h.view.key("columns").style(s.list).children(header.map((name, i) => {
						const label = name.trim() === "" ? `Column ${i + 1}` : name
						const first = file?.rows.slice(1).find((r) => (r[i] ?? "").trim() !== "")?.[i] ?? "—"
						const target = model.mapping[i] ?? "skip"
						return h.view.key(String(i)).style(s.row).children(
							h.view.style(s.text).children(
								h.text.style(s.name).prop("numberOfLines", 1).children(label),
								h.text.style(s.sample).prop("numberOfLines", 1).children(first),
							),
							Menu(h, {
								key: `column:${i}`,
								props: {
									label: targets.find((t) => t.value === target)?.label ?? "Don’t import",
									title: `Import ${label} as`,
									emphasis: "outline",
									size: "sm",
									entries: [{ _tag: "Radio", group: "target", value: target, options: targets.map((t) => ({ value: t.value, label: t.label })) }],
								},
								onEmit: only({ RequestedPickRadio: ({ value }) => ImportMessage.PickedTarget({ column: i, target: value }) }),
							}),
							i < header.length - 1 && RowSeparator(h, { inset: themeOf(h).space.md }),
						)
					})),
					error,
					h.view.key("actions").style(s.actions).children(
						Button(h, { label: "Choose another file", emphasis: "outline", onPress: ImportMessage.PressedStartOver() }),
						Button(h, { label: "Continue", tone: "accent", onPress: ImportMessage.PressedContinue(), testID: "import-continue" }),
					),
				]
				case "review": return [
					h.text.key("counts").style(s.counts).prop("accessibilityLiveRegion", "polite").children(
						[`${ready.length} ready`, bad.length > 0 && `${bad.length} can’t be imported`, skipped.length > 0 && `${skipped.length} skipped`].filter(Boolean).join(" · "),
					),
					bad.length > 0 && Callout(h, {}, "Fix the marked rows in the file and import it again. The rest can come in now."),
					h.view.key("rows").style(s.list).children(shown.map((c, i) =>
						h.view.key(String(c.line)).style(s.row).children(
							h.view.style(s.text).children(
								h.text.style(s.name).prop("numberOfLines", 1).children(c.row.name || `Row ${c.line}`),
								h.text.style(s.sample).prop("numberOfLines", 1).children([c.row.email, c.row.company].filter((v) => v !== "").join(" · ") || "—"),
								// why it won't come in
								(c.problem ?? c.skip) !== null && h.text.style(c.problem !== null ? s.error : s.sample).children(c.problem ?? c.skip ?? ""),
							),
							c.problem !== null ? Badge(h, { label: "Can’t import", tone: "danger" })
								: c.skip !== null ? Badge(h, { label: "Skipped" })
								: Badge(h, { label: "Ready", tone: "success" }),
							i < shown.length - 1 && RowSeparator(h, { inset: themeOf(h).space.md }),
						))),
					checked.length > SHOWN && h.text.key("more").style(s.meta).children(`And ${count(checked.length - SHOWN, "more row")}.`),
					error,
					h.view.key("actions").style(s.actions).children(
						Button(h, { label: "Back", emphasis: "outline", onPress: ImportMessage.PressedBack() }),
						Button(h, {
							label: ready.length === 0 ? "Nothing to import" : `Import ${count(ready.length, "person", "people")}`,
							tone: "accent",
							disabled: ready.length === 0,
							busy: model.importing,
							busyLabel: "Importing…",
							onPress: ImportMessage.PressedImport(),
							testID: "import-confirm",
						}),
					),
				]
				case "done": {
					const r = model.result
					return [
						h.text.key("big").style(s.big).prop("accessibilityLiveRegion", "polite").children(
							r === null ? "Imported." : `Imported ${count(r.created, "person", "people")}${r.companies > 0 ? ` and ${count(r.companies, "new company", "new companies")}` : ""}.`,
						),
						r !== null && r.left > 0 && h.text.key("left").style(s.intro).children(`Left out ${count(r.left, "row")}.`),
						h.view.key("actions").style({ ...s.actions, ...s.start }).children(
							Button(h, { label: "Import another file", emphasis: "outline", onPress: ImportMessage.PressedStartOver() }),
							Button(h, { label: "See your people", tone: "accent", onPress: ImportMessage.PressedPeople() }),
						),
					]
				}
			}
		}
		const page = h.props.page
		return h.scroll.style(s.screen).pipe(pageScroll(h, page)).children(LargeTitle(h, page), h.view.key("import").style(s.content).children(...step()))
	},
})
