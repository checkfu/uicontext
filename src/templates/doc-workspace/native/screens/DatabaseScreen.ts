import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { calculate, calculationLabels, calculationOf } from "../../../../domain/Calculation.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { FormConfig, type Property, Value, View } from "../../../../domain/Record.ts"
import { filterItems } from "../../../../domain/RecordQuery.ts"
import { only } from "../../../../Emit.ts"
import { Board } from "../../../../native/Board.ts"
import { Button } from "../../../../native/Button.ts"
import { FormBuilder } from "../../../../native/FormBuilder.ts"
import { FormView } from "../../../../native/FormView.ts"
import { Calendar } from "../../../../native/Calendar.ts"
import { Gallery } from "../../../../native/Gallery.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { RecordChart } from "../../../../native/RecordChart.ts"
import { RecordList } from "../../../../native/RecordList.ts"
import { Timeline } from "../../../../native/Timeline.ts"
import { TimelineScale } from "../../../../Timeline.core.ts"
import { dependenciesOf } from "../../../../domain/Dependency.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { ViewToolbar } from "../../../../native/ViewToolbar.ts"
import { Switch } from "../../../../native/Switch.ts"
import { a11yState } from "../../../../native/AccessibilityState.ts"
import { AutomationDraft, automationText, DraftPart, draftAutomation, draftChoices, newDraft, pickedDraft } from "../../../../domain/Automation.ts"
import { AiDraft, aiDraftFor, aiDraftMissing, aiFillLabel, AiPreset, aiPresetIds, aiPresets, aiInputChoices, aiPropertyOf, aiReadsLabel, draftReads, editedAiDraft, isAiPreset, isAiProperty, newAiKey, withAiInputs, withoutAi } from "../../../../domain/AiProperty.ts"
import { CheckboxGroup } from "../../../../native/CheckboxGroup.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { fieldsOf, firstMonth, ImportedRows, importNote, formConfigOf, nameOf, people, schemaOf, shownView, timelineRange, viewsOf, withView } from "../../domain/Doc.ts"
import { GetDatabase } from "../../queries/GetDatabase.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { DocWorkspaceRoute, pageRoute } from "../../routes.ts"
import { AddRecord, EditCollection, EditRecord, FillAi, GenerateRow, ImportRows, SetProperty, SetRowDefault, SubmitForm } from "../../writes.ts"
import { FilePicker } from "../../../../native/FilePicker.ts"
import { PickedFile } from "../../../../FilePicker.core.ts"
import { Menu } from "../../../../native/Menu.ts"
import { Icon } from "../../../../native/Icon.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"

// A database on a screen of its own, from a page's Open: its views as chips, Display and filters to
// change the one shown (saved on the database for everyone), and the records as that view lays them
// out. A table reads as a list on a phone; a board scrolls sideways; a calendar lists the picked
// day's records under the month. What the view adds up (a sum, the earliest date) reads above them.

const DatabaseMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedView: { view: Schema.String },
	ChangedView: { view: View },
	PressedNew: {},
	RequestedEdit: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	Settled: { request: Schema.String },
	PickedMonth: { month: Schema.String },
	PickedRange: { from: Schema.String, to: Schema.String },
	PickedScale: { scale: TimelineScale },
	PressedPage: { page: Schema.String },
	SubmittedForm: { request: Schema.String, values: Schema.Record(Schema.String, Value) },
	SettledForm: { request: Schema.String, refusal: Schema.NullOr(Schema.String) },
	PressedBuild: {},
	ChangedForm: { form: FormConfig },
	PressedAutomations: {},
	PressedNewAutomation: {},
	PickedAutomation: { part: DraftPart, value: Schema.String },
	PressedSaveAutomation: {},
	ClosedAutomation: {},
	ToggledAutomation: { id: Schema.String, on: Schema.Boolean },
	PressedAi: {},
	ToggledAiFresh: { key: Schema.String, on: Schema.Boolean },
	PressedRunAi: { key: Schema.String },
	PressedNewAi: {},
	PressedEditAi: { key: Schema.String },
	EditedAiDraft: { name: Schema.optional(Schema.String), preset: Schema.optional(AiPreset), prompt: Schema.optional(Schema.String), inputs: Schema.optional(Schema.Array(Schema.String)) },
	ClosedAiDraft: {},
	PressedSaveAi: {},
	PressedStopAi: {},
	PickedNew: { option: Schema.String },
	PickedRowDefault: { value: Schema.String },
	EditedRowRequest: { text: Schema.optional(Schema.String), template: Schema.optional(Schema.NullOr(Schema.String)) },
	ClosedRowRequest: {},
	PressedGenerate: {},
	GeneratedRow: { title: Schema.String, skipped: Schema.Array(Schema.String) },
	FailedRow: {},
	ClosedImport: {},
	ToggledImportUpdate: { update: Schema.Boolean },
	PickedCsv: { file: PickedFile },
	ImportedRows: { result: ImportedRows },
	FailedImport: {},
})

/** The New menu: a blank row, a row template by id, a row the AI writes, or a CSV's rows. */
const BLANK = "blank"
const TEMPLATE = "template:"
const GENERATE = "generate"
const IMPORT = "import"
const CSV = [".csv", ".tsv", ".txt", "text/csv", "text/comma-separated-values", "text/tab-separated-values", "text/plain"]

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	measure: { flex: 1, minHeight: 0, width: "100%", maxWidth: t.density.prose * 1.5, alignSelf: "center" },
	head: { gap: t.space.xs, paddingHorizontal: t.space.lg, paddingTop: t.space.md },
	title: { ...t.type.section, fontSize: t.font.xl, color: t.color.fg },
	place: { ...t.type.body, color: t.color.accent },
	linked: { ...t.type.body, color: t.color.muted },
	automations: { gap: t.space.sm, paddingVertical: t.space.xs },
	draftRow: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	draftLead: { ...t.type.body, color: t.color.muted, minWidth: 88 },
	aiRow: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	newRow: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.lg, paddingBottom: t.space.sm },
	note: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted, flex: 1, minWidth: 0 },
	aiText: { flex: 1, minWidth: 0 },
	records: { flex: 1, minHeight: 0 },
	summary: { flexDirection: "row", flexWrap: "wrap", columnGap: t.space.lg, rowGap: t.space.xs, paddingHorizontal: t.space.lg, paddingBottom: t.space.sm },
	calc: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted, fontVariant: ["tabular-nums"] },
	form: { padding: t.space.lg, paddingBottom: t.space.xxl, gap: t.space.lg },
} as const))

export const DatabaseScreen = Native.component({
	name: "DatabaseScreen",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({
		outcomes: Schema.Array(Outcome),
		month: Schema.NullOr(Schema.String),
		/** the answer to the form's latest response */
		formOutcome: Schema.NullOr(Outcome),
		/** the form's questions are open to edit */
		building: Schema.Boolean,
		/** the days a timeline shows, once the person moved it, and its scale */
		range: Schema.NullOr(Schema.Struct({ from: Schema.String, to: Schema.String })),
		scale: TimelineScale,
		/** the database's automations are listed, to turn on or off */
		automating: Schema.Boolean,
		/** a new automation being built */
		automation: Schema.NullOr(AutomationDraft),
		/** its AI properties are listed, to run or pause */
		aiOpen: Schema.Boolean,
		/** an AI property being set up, in its sheet */
		aiDraft: Schema.NullOr(AiDraft),
		/** a row for the AI to write: the request, the row template it follows, and whether it's writing */
		rowRequest: Schema.NullOr(Schema.Struct({ text: Schema.String, template: Schema.NullOr(Schema.String), busy: Schema.Boolean })),
		/** what the last AI-written row came to */
		rowNote: Schema.NullOr(Schema.String),
		/** the CSV import's sheet: closed, open, or reading a file */
		importing: Schema.Literals(["closed", "open", "busy"]),
		/** rows named like existing ones update them, rather than being added */
		importUpdate: Schema.Boolean,
	}),
	message: DatabaseMessage,
	reads: { theme: themeSource },
	queries: { database: { query: GetDatabase, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({ outcomes: [], month: null, formOutcome: null, building: false, range: null, scale: "day" as const, automating: false, automation: null, aiOpen: false, aiDraft: null, rowRequest: null, rowNote: null, importing: "closed" as const, importUpdate: true }),
	update: {
		PressedRetry: ($) => $.run(ReloadDocs.make()),
		PickedView: ($, { view }) => $.run(EditCollection.make({ collection: $.props.id, view })),
		ChangedView: ($, { view }) => {
			if (!AsyncResult.isSuccess($.queries.database)) return $.model
			const found = $.queries.database.value.collection
			return $.run(EditCollection.make({ collection: $.props.id, views: withView(viewsOf(found), shownView(found).id, view) }))
		},
		PressedNew: ($) => $.run(AddRecord.make({ collection: $.props.id })),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] })
				.run(EditRecord.make({ collection: $.props.id, item, key, value }).pipe(Command.map(() => DatabaseMessage.Settled({ request })))),
		Settled: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		PickedMonth: ($, { month }) => $.evolve({ month }),
		PressedAutomations: ($) => $.evolve({ automating: (open) => !open }),
		PressedNewAutomation: ($) => (AsyncResult.isSuccess($.queries.database) ? $.evolve({ automation: newDraft(fieldsOf($.queries.database.value.collection)) }) : $.model),
		PickedAutomation: ($, { part, value }) => {
			const draft = $.model.automation
			return draft === null || !AsyncResult.isSuccess($.queries.database) ? $.model : $.evolve({ automation: pickedDraft(draft, part, value, fieldsOf($.queries.database.value.collection)) })
		},
		ClosedAutomation: ($) => $.evolve({ automation: null }),
		PressedSaveAutomation: ($) => {
			const draft = $.model.automation
			if (draft === null || !AsyncResult.isSuccess($.queries.database)) return $.model
			const { collection } = $.queries.database.value
			const before = collection.automations ?? []
			// the first number no automation has taken
			let n = before.length + 1
			while (before.some((a) => a.id.startsWith(`auto-${n}-`))) n++
			const made = draftAutomation(draft, fieldsOf(collection), `auto-${n}-${draft.field || "notify"}`)
			return made === null ? $.model : $.evolve({ automation: null, automating: true }).run(EditCollection.make({ collection: $.props.id, automations: [...before, made] }))
		},
		ToggledAutomation: ($, { id, on }) => {
			if (!AsyncResult.isSuccess($.queries.database)) return $.model
			const automations = ($.queries.database.value.collection.automations ?? []).map((a) => (a.id === id ? { ...a, on } : a))
			return $.run(EditCollection.make({ collection: $.props.id, automations }))
		},
		PressedAi: ($) => $.evolve({ aiOpen: (open) => !open }),
		// fresh: written again as rows change; off, a changed row's cell says it's out of date
		ToggledAiFresh: ($, { key, on }) => {
			if (!AsyncResult.isSuccess($.queries.database)) return $.model
			const property = fieldsOf($.queries.database.value.collection).find((f) => f.key === key)
			return property?.ai === undefined ? $.model : $.run(SetProperty.make({ collection: $.props.id, property: { ...property, ai: { ...property.ai, paused: !on } }, fill: on }))
		},
		PressedRunAi: ($, { key }) => $.run(FillAi.make({ collection: $.props.id, key })),
		// setting one up: a name, what it writes, and the words that asks for
		PressedNewAi: ($) => $.evolve({ aiDraft: aiDraftFor(null, "summary", AsyncResult.isSuccess($.queries.database) ? fieldsOf($.queries.database.value.collection) : []) }),
		PressedEditAi: ($, { key }) => {
			if (!AsyncResult.isSuccess($.queries.database)) return $.model
			const property = fieldsOf($.queries.database.value.collection).find((f) => f.key === key)
			return property?.ai === undefined ? $.model : $.evolve({ aiDraft: aiDraftFor(property, property.ai.preset) })
		},
		EditedAiDraft: ($, { name, preset, prompt, inputs }) => {
			if ($.model.aiDraft === null) return $.model
			const fields = AsyncResult.isSuccess($.queries.database) ? fieldsOf($.queries.database.value.collection) : []
			const draft = editedAiDraft($.model.aiDraft, { name, preset, prompt }, fields)
			return $.evolve({ aiDraft: inputs === undefined ? draft : withAiInputs(draft, inputs, fields) })
		},
		ClosedAiDraft: ($) => $.evolve({ aiDraft: null }),
		PressedSaveAi: ($) => {
			const draft = $.model.aiDraft
			if (draft === null || aiDraftMissing(draft) !== null || !AsyncResult.isSuccess($.queries.database)) return $.model
			const fields = fieldsOf($.queries.database.value.collection)
			const existing = draft.key === null ? undefined : fields.find((f) => f.key === draft.key)
			return $.evolve({ aiDraft: null, aiOpen: true }).run(SetProperty.make({ collection: $.props.id, property: aiPropertyOf(draft, existing, draft.key ?? newAiKey(fields)), fill: true }))
		},
		// the column stays, typed by people from now on
		PressedStopAi: ($) => {
			const key = $.model.aiDraft?.key
			if (key == null || !AsyncResult.isSuccess($.queries.database)) return $.model
			const property = fieldsOf($.queries.database.value.collection).find((f) => f.key === key)
			return property === undefined ? $.model : $.evolve({ aiDraft: null }).run(SetProperty.make({ collection: $.props.id, property: withoutAi(property), fill: false }))
		},
		PickedNew: ($, { option }) => {
			if (option === GENERATE) return $.evolve({ rowRequest: { text: "", template: null, busy: false }, rowNote: null })
			// blank even when the database starts rows from a template
			if (option === BLANK) return $.run(AddRecord.make({ collection: $.props.id, template: "" }))
			if (option === IMPORT) return $.evolve({ importing: "open", rowNote: null })
			return option.startsWith(TEMPLATE) ? $.run(AddRecord.make({ collection: $.props.id, template: option.slice(TEMPLATE.length) })) : $.model
		},
		PickedRowDefault: ($, { value }) => $.run(SetRowDefault.make({ collection: $.props.id, template: value === "" ? null : value })),
		EditedRowRequest: ($, { text, template }) => {
			const asked = $.model.rowRequest
			return asked === null || asked.busy ? $.model : $.evolve({ rowRequest: { text: text ?? asked.text, template: template === undefined ? asked.template : template, busy: false } })
		},
		ClosedRowRequest: ($) => $.model.rowRequest?.busy === true ? $.model : $.evolve({ rowRequest: null }),
		PressedGenerate: ($) => {
			const asked = $.model.rowRequest
			if (asked === null || asked.busy || asked.text.trim() === "") return $.model
			return $.evolve({ rowRequest: { ...asked, busy: true } }).run(GenerateRow.make({ collection: $.props.id, request: asked.text.trim(), template: asked.template }).pipe(Command.match({
				onSuccess: ({ title, skipped }) => DatabaseMessage.GeneratedRow({ title, skipped }),
				onFailure: () => DatabaseMessage.FailedRow(),
			})))
		},
		GeneratedRow: ($, { title, skipped }) => $.evolve({ rowRequest: null, rowNote: `Added “${title}”.${skipped.length === 0 ? "" : ` Left out: ${skipped.join("; ")}.`}` }),
		FailedRow: ($) => $.evolve({ rowRequest: (r) => (r === null ? null : { ...r, busy: false }), rowNote: "Couldn’t write that row. Try again." }),
		ClosedImport: ($) => ($.model.importing === "busy" ? $.model : $.evolve({ importing: "closed" })),
		ToggledImportUpdate: ($, { update }) => ($.model.importing === "open" ? $.evolve({ importUpdate: update }) : $.model),
		PickedCsv: ($, { file }) => $.model.importing !== "open" ? $.model
			: file.text === undefined ? $.evolve({ importing: "closed", rowNote: `Couldn’t read ${file.name}.` })
			: $.evolve({ importing: "busy" }).run(ImportRows.make({ collection: $.props.id, csv: file.text, update: $.model.importUpdate }).pipe(Command.match({
				onSuccess: (result) => DatabaseMessage.ImportedRows({ result }),
				onFailure: () => DatabaseMessage.FailedImport(),
			}))),
		ImportedRows: ($, { result }) => $.evolve({ importing: "closed", rowNote: importNote(result) }),
		FailedImport: ($) => $.evolve({ importing: "closed", rowNote: "Couldn’t import that file: the database is gone." }),
		PickedRange: ($, { from, to }) => $.evolve({ range: { from, to } }),
		PickedScale: ($, { scale }) => $.evolve({ scale }),
		PressedPage: ($, { page }) => $.run(Router.push(DocWorkspaceRoute, pageRoute(page)).pipe(Command.asNoop)),
		SubmittedForm: ($, { request, values }) => {
			if (!AsyncResult.isSuccess($.queries.database)) return $.model
			const view = shownView($.queries.database.value.collection).id
			return $.evolve({ formOutcome: pending(request) }).run(SubmitForm.make({ collection: $.props.id, view, values }).pipe(Command.match({
				onSuccess: () => DatabaseMessage.SettledForm({ request, refusal: null }),
				onFailure: () => DatabaseMessage.SettledForm({ request, refusal: "This form isn’t taking responses right now." }),
			})))
		},
		SettledForm: ($, { request, refusal }) => $.evolve({ formOutcome: refusal === null ? accepted(request) : refused(request, refusal) }),
		PressedBuild: ($) => $.evolve({ building: !$.model.building }),
		ChangedForm: ($, { form }) => {
			if (!AsyncResult.isSuccess($.queries.database)) return $.model
			const found = $.queries.database.value.collection
			const shown = shownView(found)
			return $.run(EditCollection.make({ collection: $.props.id, views: withView(viewsOf(found), shown.id, { ...shown.view, form }) }))
		},
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		return h.view.style(s.screen).prop("testID", `database-screen-${h.props.id}`).children(h.view.style(s.measure).children(
			QueryView(h, h.queries.database, {
				label: "Loading the database",
				fill: true,
				copy: { Unreachable: "Couldn’t load this database.", PageNotFound: "This database no longer exists." },
				retry: DatabaseMessage.PressedRetry(),
				ready: ({ collection, page }, { refreshing }) => {
					const schema = schemaOf(collection)
					const views = viewsOf(collection)
					const saved = shownView(collection)
					const view = saved.view
					const fields = fieldsOf(collection)
					const records = collection.items
					const automations = collection.automations ?? []
					const ai = fields.filter(isAiProperty)
					const templates = collection.templates ?? []
					const label = collection.title
					const shown = filterItems(records, view.filter, fields).length
					const noun = { one: schema.title.toLowerCase(), other: `${schema.title.toLowerCase()}s` }
					const edit = {
						RequestedEdit: ({ request, item, key, value }: { readonly request: string; readonly item: string; readonly key: string; readonly value: Value }) =>
							DatabaseMessage.RequestedEdit({ request, item, key, value }),
						RequestedCreate: () => DatabaseMessage.PressedNew(),
					}
					const key = `${saved.id}:${view.layout}`
					// what the view adds up, as the browser's grid shows under its columns
					const counted = filterItems(records, view.filter, fields)
					const summary = [{ key: "title", label: schema.title, kind: "text" as const }, ...fields].flatMap((field) => {
						const picked = calculationOf(view.calculations, field)
						const result = picked === undefined ? null : calculate(picked, field, counted)
						return picked === undefined || result === null ? [] : [{ key: field.key, words: `${field.label} · ${calculationLabels[picked].short} ${result}` }]
					})
					const laidOut = () => {
						switch (view.layout) {
							case "board":
								return Board(h, { key, props: { label, records, fields, view, card: schema.card.map((k) => ({ key: k })), create: schema.create, outcomes: model.outcomes }, onEmit: only(edit) })
							case "calendar":
								return Calendar(h, {
									key,
									props: { label, records, fields, view, month: model.month ?? firstMonth(records, view, h.props.now), today: h.props.now.slice(0, 10), create: schema.create, outcomes: model.outcomes },
									onEmit: only({ ...edit, RequestedMonth: ({ month }) => DatabaseMessage.PickedMonth({ month }) }),
								})
							case "gallery":
								return Gallery(h, { key, props: { label, records, fields, view, create: schema.create }, onEmit: only({ RequestedCreate: () => DatabaseMessage.PressedNew() }) })
							case "form": {
								const form = formConfigOf(view, label, fields)
								return h.scroll.key(`form:${saved.id}`).contentContainerStyle(s.form).keyboardShouldPersistTaps("handled").children(
									Button(h, { label: model.building ? "Done" : "Edit questions", size: "sm", emphasis: model.building ? "solid" : "outline", onPress: DatabaseMessage.PressedBuild(), testID: "form-build" }),
									model.building
										? FormBuilder(h, { key: `${key}:build`, props: { label: saved.label, fields, form, titleLabel: schema.title }, onEmit: { RequestedForm: ({ form }) => DatabaseMessage.ChangedForm({ form }) } })
										: FormView(h, {
											key,
											props: { label: saved.label, records, fields, view: { ...view, form }, outcome: model.formOutcome },
											onEmit: only({ RequestedSubmit: ({ request, values }) => DatabaseMessage.SubmittedForm({ request, values }) }),
										}),
								)
							}
							case "timeline": {
								const range = model.range ?? timelineRange(records, view, h.props.now)
								return Timeline(h, {
									key,
									props: {
										label, records, fields, view, from: range.from, to: range.to, scale: model.scale, today: h.props.now.slice(0, 10), outcomes: model.outcomes,
										dependencies: schema.dependencies === undefined ? [] : dependenciesOf(records, schema.dependencies.field),
									},
									onEmit: only({
										RequestedEdit: edit.RequestedEdit,
										RequestedRange: ({ from, to }) => DatabaseMessage.PickedRange({ from, to }),
										RequestedScale: ({ scale }) => DatabaseMessage.PickedScale({ scale }),
									}),
								})
							}
							case "chart":
								return RecordChart(h, {
									key,
									props: { label: `${label} · ${saved.label}`, properties: fields, items: counted, ...(view.chart === undefined ? {} : { config: view.chart }) },
									onEmit: only({ RequestedConfig: ({ config }) => DatabaseMessage.ChangedView({ view: { ...view, chart: config } }) }),
								})
							default:
								// a table's every column doesn't fit a phone: a few fields per row, as the card shows
								return RecordList(h, {
									key,
									props: { label, records, fields, view, columns: [...schema.card, ...ai.map((p) => p.key).filter((k) => !view.hidden.includes(k))].map((k) => ({ key: k })), create: schema.create, outcomes: model.outcomes, empty: { title: `No ${noun.other} here`, hint: `${schema.title}s that match this view show here.` } },
									// a row opens as its own page
									onEmit: only({ ...edit, RequestedOpen: ({ item }: { readonly item: string }) => DatabaseMessage.PressedPage({ page: item }) }),
								})
						}
					}
					const automationSheet = (draft: AutomationDraft, fields: ReadonlyArray<Property>, noun: string) => {
						const choices = draftChoices(draft, fields, noun, people)
						const pick = (part: DraftPart, lead: string, value: string, options: ReadonlyArray<{ readonly value: string; readonly label: string }>) =>
							h.view.key(part).style(s.draftRow).children(
								h.text.style(s.draftLead).children(lead),
								Menu(h, {
									key: `automation-${part}`,
									props: {
										label: options.find((o) => o.value === value)?.label ?? "Pick one",
										title: lead,
										emphasis: "outline",
										size: "sm",
										entries: [{ _tag: "Radio" as const, group: part, value, options }],
									},
									onEmit: only({ RequestedPickRadio: ({ value }) => DatabaseMessage.PickedAutomation({ part, value }) }),
								}),
							)
						return [
							pick("when", "When", draft.when, choices.when),
							draft.when !== "added" && pick("to", "is set to", draft.to, choices.to),
							pick("field", "set", draft.field, choices.field),
							draft.field !== "" && pick("value", "to", draft.value, choices.value),
							pick("notify", "and notify", draft.notify, choices.notify),
							draft.notify !== "" && TextField(h, { key: "automation-message", label: "What it says", value: draft.message, placeholder: "{title} is ready for review", onChange: (value) => DatabaseMessage.PickedAutomation({ part: "message", value }), testID: "automation-message" }),
						]
					}
					const aiSheet = (draft: AiDraft) => {
						const asks = aiPresets[draft.preset].asks
						const missing = aiDraftMissing(draft)
						return [
							TextField(h, { key: "ai-name", label: "Name", value: draft.name, onChange: (name) => DatabaseMessage.EditedAiDraft({ name }), testID: "ai-name" }),
							RadioGroup(h, {
								key: "ai-preset",
								label: "What it writes",
								value: draft.preset,
								options: aiPresetIds.map((preset) => ({ value: preset, label: aiPresets[preset].label, description: aiPresets[preset].description })),
								onChange: (preset) => DatabaseMessage.EditedAiDraft(isAiPreset(preset) ? { preset } : {}),
							}),
							asks !== undefined && TextField(h, { key: `ai-prompt:${draft.preset}`, label: asks.label, value: draft.prompt, placeholder: asks.placeholder, onChange: (prompt) => DatabaseMessage.EditedAiDraft({ prompt }), testID: "ai-prompt" }),
							CheckboxGroup(h, {
								key: "ai-inputs",
								legend: "Reads",
								options: aiInputChoices(draft, fields).map((c) => ({ value: c.key, label: c.label })),
								value: draftReads(draft, fields),
								onChange: (inputs) => DatabaseMessage.EditedAiDraft({ inputs }),
								testID: "ai-inputs",
							}),
							h.text.style(s.note).children(missing === null ? "It writes every row now, and again when what it reads changes." : `${missing} to save it.`),
						]
					}
					return h.view.style({ flex: 1 }).children(
						h.view.style(s.head).children(
							// the bar names a database; a linked view, which the bar can't name, says its own
							collection.source !== undefined && h.text.style(s.title).prop("role", "heading").prop("numberOfLines", 2).children(label),
							collection.source !== undefined && h.text.style(s.linked).children(`↗ Linked to ${collection.source.title}`),
							page !== null && Pressable(h, { onPress: DatabaseMessage.PressedPage({ page: page.id }), props: { ...pressFeedback({ opacity: 0.6 }) } })
								.style({ alignSelf: "flex-start" })
								.prop("role", "link")
								.prop("accessibilityLabel", `Open ${page.title || "Untitled"}`)
								.children(h.text.style(s.place).prop("numberOfLines", 1).children(`In ${page.icon === undefined ? "" : `${page.icon} `}${page.title || "Untitled"}`)),
							// what fills itself in: each automation in plain words, to turn on or off, and a new one
							Pressable(h, { onPress: automations.length === 0 ? DatabaseMessage.PressedNewAutomation() : DatabaseMessage.PressedAutomations(), props: { ...pressFeedback({ opacity: 0.6 }) } })
								.style({ alignSelf: "flex-start" })
								.prop("role", "button")
								.prop("accessibilityState", automations.length === 0 ? undefined : a11yState({ expanded: model.automating }))
								.prop("testID", "automations")
								.children(h.text.style(s.linked).children(automations.length === 0 ? "⚡ Add an automation" : `⚡ ${automations.filter((a) => a.on).length} of ${automations.length} automations on ${model.automating ? "▾" : "▸"}`)),
							model.automating && automations.length > 0 && h.view.style(s.automations).children(
								...automations.map((a) =>
									Switch(h, { key: a.id, checked: a.on, label: automationText(a, fields, schema.title.toLowerCase(), nameOf), onToggle: (on) => DatabaseMessage.ToggledAutomation({ id: a.id, on }) })),
								h.view.style({ alignSelf: "flex-start" }).children(Button(h, { label: "New automation", size: "sm", emphasis: "ghost", icon: Icon(h, "plus", 14), onPress: DatabaseMessage.PressedNewAutomation(), testID: "automation-new" })),
							),
							// what the AI writes in each row: kept fresh as rows change, or run by hand
							Pressable(h, { onPress: ai.length === 0 ? DatabaseMessage.PressedNewAi() : DatabaseMessage.PressedAi(), props: { ...pressFeedback({ opacity: 0.6 }) } })
								.style({ alignSelf: "flex-start" })
								.prop("role", "button")
								.prop("accessibilityState", ai.length === 0 ? undefined : a11yState({ expanded: model.aiOpen }))
								.prop("testID", "ai-properties")
								.children(h.text.style(s.linked).children(ai.length === 0 ? "✦ Add an AI property" : `✦ ${ai.length === 1 ? "1 AI property" : `${ai.length} AI properties`} ${model.aiOpen ? "▾" : "▸"}`)),
							model.aiOpen && h.view.style(s.automations).children(...ai.map((p) => h.view.key(p.key).style(s.aiRow).children(
								h.view.style(s.aiText).children(
									Switch(h, { checked: p.ai.paused !== true, label: `${p.label} · ${aiFillLabel(p.ai)}`, description: [p.ai.paused === true ? "Paused: changed rows say they’re out of date." : "Written again when a row changes.", aiReadsLabel(p, fields)].filter((line) => line !== null).join(" "), onToggle: (on) => DatabaseMessage.ToggledAiFresh({ key: p.key, on }) }),
								),
								Button(h, { label: "Run", size: "sm", emphasis: "outline", busy: records.some((r) => r.cells?.[p.key]?.status === "generating"), onPress: DatabaseMessage.PressedRunAi({ key: p.key }), testID: `ai-run-${p.key}` }),
								Button(h, { label: "Edit", size: "sm", emphasis: "ghost", onPress: DatabaseMessage.PressedEditAi({ key: p.key }), testID: `ai-edit-${p.key}` }).prop("accessibilityLabel", `Edit ${p.label}`),
							)), Button(h, { label: "New AI property", size: "sm", emphasis: "ghost", onPress: DatabaseMessage.PressedNewAi(), testID: "ai-new" }).key("ai-new").style({ alignSelf: "flex-start" })),
						),
						ViewToolbar(h, {
							key: `toolbar:${saved.id}`,
							props: { label, fields, view, views, active: saved.id, layouts: ["table", "list", "board", "calendar", "gallery", "timeline", "chart", "form"], count: refreshing && records.length === 0 ? undefined : { shown, total: records.length, noun: { one: noun.one, other: noun.other } } },
							onEmit: only({
								RequestedView: ({ view }) => DatabaseMessage.ChangedView({ view }),
								RequestedSelectView: ({ view }) => DatabaseMessage.PickedView({ view }),
							}),
						}),
						// new rows: blank, from a template, or written by the AI
						h.view.style(s.newRow).children(
							Menu(h, {
								key: "new",
								props: {
									label: schema.create,
									title: schema.create,
									entries: [
										{ _tag: "Item" as const, value: BLANK, label: `Blank ${schema.title.toLowerCase()}` },
										...templates.map((t) => ({ _tag: "Item" as const, value: `${TEMPLATE}${t.id}`, label: t.label })),
										{ _tag: "Separator" as const },
										{ _tag: "Item" as const, value: GENERATE, label: "Generate with AI…", description: "Describe it; the AI fills it in." },
										{ _tag: "Item" as const, value: IMPORT, label: "Import CSV…", description: "Columns fill the properties they’re named after." },
										...(templates.length === 0 ? [] : [
											{ _tag: "Separator" as const },
											{ _tag: "Radio" as const, group: "start-from", label: "New rows start from", value: collection.rowDefault ?? "", options: [{ value: "", label: "Blank" }, ...templates.map((t) => ({ value: t.id, label: t.label }))] },
										]),
									],
									size: "sm",
								},
								onEmit: only({
									RequestedPick: ({ value }) => DatabaseMessage.PickedNew({ option: value }),
									RequestedPickRadio: ({ value }) => DatabaseMessage.PickedRowDefault({ value }),
								}),
							}),
							model.rowNote !== null && h.text.style(s.note).prop("role", "status").prop("accessibilityLiveRegion", "polite").prop("numberOfLines", 2).children(model.rowNote),
						),
						summary.length > 0 && h.view.style(s.summary).prop("accessibilityLabel", "Calculations").children(
							...summary.map(({ key, words }) => h.text.key(key).style(s.calc).children(words)),
						),
						h.view.style(s.records).children(laidOut()),
						Sheet(h, {
							key: "row-request",
							open: model.rowRequest !== null,
							title: `New ${noun.one} with AI`,
							onOpenChange: (open) => (open ? undefined : DatabaseMessage.ClosedRowRequest()),
							children: model.rowRequest === null ? [] : [
								TextField(h, {
									key: "row-request",
									label: "What should it be?",
									value: model.rowRequest.text,
									placeholder: "Fix the slow search, for Theo",
									multiline: true,
									autoFocus: true,
									disabled: model.rowRequest.busy,
									onChange: (text) => DatabaseMessage.EditedRowRequest({ text }),
									testID: "row-request",
								}),
								templates.length > 0 && SegmentedControl(h, {
									key: "row-template",
									label: "Template",
									value: model.rowRequest.template ?? "",
									options: [{ value: "", label: "None" }, ...templates.map((t) => ({ value: t.id, label: t.label }))],
									onChange: (value) => DatabaseMessage.EditedRowRequest({ template: value === "" ? null : value }),
								}),
							],
							footer: [Button(h, { label: "Generate", tone: "primary", busy: model.rowRequest?.busy === true, busyLabel: "Writing…", disabled: (model.rowRequest?.text.trim() ?? "") === "", onPress: DatabaseMessage.PressedGenerate(), testID: "row-generate" })],
						}),
						// an AI property: its name, what it writes, and the words that asks for
						Sheet(h, {
							key: "ai-draft",
							open: model.aiDraft !== null,
							title: model.aiDraft?.key == null ? "New AI property" : "AI property",
							onOpenChange: (open) => (open ? undefined : DatabaseMessage.ClosedAiDraft()),
							children: model.aiDraft === null ? [] : aiSheet(model.aiDraft),
							footer: model.aiDraft === null ? [] : [
								model.aiDraft.key !== null && Button(h, { label: "Stop using AI", emphasis: "ghost", onPress: DatabaseMessage.PressedStopAi(), testID: "ai-stop" }),
								Button(h, { label: model.aiDraft.key === null ? "Add" : "Save", tone: "primary", disabled: aiDraftMissing(model.aiDraft) !== null, onPress: DatabaseMessage.PressedSaveAi(), testID: "ai-save" }),
							],
						}),
						// a new automation: when, what it sets, whom it tells, each picked from a list
						Sheet(h, {
							key: "automation",
							open: model.automation !== null,
							title: "New automation",
							onOpenChange: (open) => (open ? undefined : DatabaseMessage.ClosedAutomation()),
							children: model.automation === null ? [] : automationSheet(model.automation, fields, schema.title.toLowerCase()),
							footer: model.automation === null ? [] : [
								Button(h, { label: "Save", tone: "primary", disabled: draftAutomation(model.automation, fields, "") === null, onPress: DatabaseMessage.PressedSaveAutomation(), testID: "automation-save" }),
							],
						}),
						// a CSV whose rows join this database, from the phone's files
						Sheet(h, {
							key: "import",
							open: model.importing !== "closed",
							title: `Import CSV into ${label}`,
							onOpenChange: (open) => (open ? undefined : DatabaseMessage.ClosedImport()),
							children: model.importing === "closed" ? [] : [
								h.text.style(s.note).children(`The column named “${schema.title}”, or the first one, names each row. Other columns fill the property with the same name.`),
								Switch(h, {
									key: "import-update",
									checked: model.importUpdate,
									disabled: model.importing === "busy",
									label: "Update rows with the same name",
									description: model.importUpdate ? "Its filled cells replace theirs; other rows are added." : "Every row is added, even ones with names already here.",
									onToggle: (update) => DatabaseMessage.ToggledImportUpdate({ update }),
								}),
								FilePicker(h, {
									key: "import-file",
									props: { label: "Choose a CSV file", accept: CSV, read: "text", ...(model.importing === "busy" ? { disabledReason: "Importing…" } : {}) },
									onEmit: { Picked: ({ files }) => DatabaseMessage.PickedCsv({ file: files[0]! }) },
								}),
							],
						}),
					)
				},
			}),
		))
	},
})
