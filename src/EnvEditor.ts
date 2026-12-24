import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { Input } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"
import { countLabel, labels, localeOf, localeSource } from "./Locale.ts"
import { envEditorLabels } from "./locale/en/envEditor.ts"

const { t, tParts } = labels(envEditorLabels)

// EnvEditor: the names and values an app, a deploy or an agent's tools run with: API keys, a
// database's address, feature switches. One row each, a name and a value; a secret's value is
// hidden until its eye is pressed. Pasting a .env file into a name field adds every line in it
// (comments, `export` and quotes handled), so moving a project's settings over is one paste. Names
// are checked as they're typed: a name used twice, a name with spaces or dashes, or a value with no
// name is marked on its row, and the app hears whether the set can be saved.
//
//   EnvEditor(h, { props: { label: "Environment variables", value: project.env },
//     onEmit: { RequestedChange: ({ value, valid }) => Msg.EditedEnv({ vars: value, valid }) } })
//
// `parseDotenv` reads a .env file the same way, for an import on the server.

export const EnvVar = /* @__PURE__ */ Schema.Struct({
	key: Schema.String,
	value: Schema.String,
	/** Hidden until revealed: a key, a token, a password. */
	secret: Schema.optional(Schema.Boolean),
})
export type EnvVar = typeof EnvVar.Type

const SECRET_NAME = /(SECRET|TOKEN|PASSWORD|PASS|KEY|PRIVATE|CREDENTIAL)/i

/** The variables a .env file sets, in order: comments and blank lines skipped, `export` and quotes taken off. Names that look like keys or tokens are marked secret. */
export const parseDotenv = (text: string): ReadonlyArray<EnvVar> => {
	const out: Array<EnvVar> = []
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.trim()
		if (line === "" || line.startsWith("#")) continue
		const match = /^(?:export\s+)?([^=\s]+)\s*=\s*(.*)$/.exec(line)
		if (match === null) continue
		let value = match[2]!
		const quote = value[0]
		if ((quote === "\"" || quote === "'") && value.lastIndexOf(quote) > 0) {
			value = value.slice(1, value.lastIndexOf(quote))
			if (quote === "\"") value = value.replace(/\\n/g, "\n")
		} else value = value.replace(/\s+#.*$/, "")
		out.push({ key: match[1]!, value, ...(SECRET_NAME.test(match[1]!) ? { secret: true } : {}) })
	}
	return out
}

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

/** What's wrong with each row, by index: a name used twice, a name a shell can't use, or a value with no name. */
export const envProblems = (vars: ReadonlyArray<Pick<EnvVar, "key" | "value">>): ReadonlyArray<string | null> => {
	const seen = new Map<string, number>()
	for (const v of vars) if (v.key.trim() !== "") seen.set(v.key.trim(), (seen.get(v.key.trim()) ?? 0) + 1)
	return vars.map((v) => {
		const key = v.key.trim()
		if (key === "") return v.value === "" ? null : "Give this value a name."
		if (!NAME.test(v.key)) return "Use letters, digits and _ only, not starting with a digit."
		if ((seen.get(key) ?? 0) > 1) return `${key} is set more than once.`
		return null
	})
}

export const EnvEditorProps = /* @__PURE__ */ Schema.Struct({
	/** What the variables are for: "Production environment". */
	label: Schema.String,
	/** The named variables; the app keeps them and hears each change. */
	value: Schema.Array(EnvVar),
	/** Starts the ids inside it, unique on the page; "env" by default. */
	id: Schema.optional(Schema.String),
	/** For the counts; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type EnvEditorProps = typeof EnvEditorProps.Type

export const EnvEditorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** The set changed: the named variables, in order, and whether every row is fine to save. */
	RequestedChange: { value: Schema.Array(EnvVar), valid: Schema.Boolean },
})

/** A row with no name yet: not in the app's value, kept here at its place in the list. */
const Draft = /* @__PURE__ */ Schema.Struct({ at: Schema.Number, key: Schema.String, value: Schema.String, secret: Schema.Boolean })
type Draft = typeof Draft.Type

interface Row {
	readonly key: string
	readonly value: string
	readonly secret: boolean
}

// rows are by place in the list: the app's variables, with the unnamed drafts at their places
const EnvEditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ChangedKey: { row: Schema.Number, key: Schema.String },
	ChangedValue: { row: Schema.Number, value: Schema.String },
	ToggledShown: { row: Schema.Number },
	ToggledSecret: { row: Schema.Number },
	ClickedRemove: { row: Schema.Number },
	ClickedAdd: {},
	PastedFile: { row: Schema.Number, text: Schema.String },
})

/** A paste of several lines into a name field becomes rows, instead of one long name. */
const HearPastes = /* @__PURE__ */ Mount.makeStream("EnvEditor.HearPastes", {}, (node: HTMLElement) =>
	Stream.callback<{ readonly row: number; readonly text: string }>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const paste = (event: ClipboardEvent) => {
					const target = event.target instanceof HTMLInputElement ? event.target : null
					const row = target?.dataset.envKey
					const text = event.clipboardData?.getData("text/plain") ?? ""
					if (row === undefined || !(text.includes("\n") || text.includes("="))) return
					event.preventDefault()
					Queue.offerUnsafe(queue, { row: Number(row), text })
				}
				node.addEventListener("paste", paste)
				return () => node.removeEventListener("paste", paste)
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	).pipe(Stream.map(({ row, text }) => EnvEditorMessage.PastedFile({ row, text }))))

const rowIn = stylex.keyframes({ from: { opacity: 0, transform: "translateY(-4px)" } })

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.md, minInlineSize: 0, containerType: "inline-size", inlineSize: "100%" },
	head: { display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: space.sm },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	tally: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	rows: { display: "grid", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	row: {
		display: "grid",
		// the buttons' column is three buttons wide on every row, so names and values line up whether a row has an eye or not
		gridTemplateColumns: { default: `minmax(0, 2fr) minmax(0, 3fr) calc(3 * ${density.control} + 4px)`, "@container (max-width: 520px)": `minmax(0, 1fr) calc(3 * ${density.control} + 4px)` },
		alignItems: "center",
		gap: space.sm,
		animationName: { default: rowIn, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: motion.base,
		animationTimingFunction: motion.easeOut,
	},
	key: { fontFamily: family.mono, gridColumnStart: { default: null, "@container (max-width: 520px)": "1" }, gridColumnEnd: { default: null, "@container (max-width: 520px)": "-1" } },
	value: { fontFamily: family.mono },
	actions: { display: "flex", justifyContent: "flex-end", gap: space.xxs },
	icon: {
		position: "relative",
		display: "inline-grid",
		placeItems: "center",
		inlineSize: density.control,
		blockSize: density.control,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":is([aria-pressed=true])": color.raised },
		color: { default: color.muted, ":is([aria-pressed=true])": color.fg },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, color, transform",
		transitionDuration: motion.fast,
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	problem: { gridColumnStart: "1", gridColumnEnd: "-1", margin: 0, fontSize: font.xs, color: color.danger },
	foot: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md },
	add: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minBlockSize: density.control,
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.lineStrong,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
	},
	hint: { margin: 0, fontSize: font.xs, color: color.muted },
	code: { fontFamily: family.mono },
})


const svg = <M>(h: Html.H<M>, d: ReadonlyArray<string>) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "16", height: "16", fill: "none", "aria-hidden": "true" }).children(
		...d.map((path) => h.path.attrs({ d: path, stroke: "currentColor", "stroke-width": "1.4", "stroke-linecap": "round", "stroke-linejoin": "round" })),
	)
const eye = ["M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8Z", "M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"]
const lock = ["M4 7V5a4 4 0 0 1 8 0v2", "M3.5 7h9v6.5h-9z"]
const cross = ["M4 4l8 8M12 4l-8 8"]

const named = (r: Row) => r.key.trim() !== ""
const blank: Row = { key: "", value: "", secret: false }

/** The list as shown: the app's variables with the drafts at their places; an empty list has one row to type in. */
const rowsOf = (value: ReadonlyArray<EnvVar>, drafts: ReadonlyArray<Draft>): ReadonlyArray<Row> => {
	const rows: Array<Row> = []
	const waiting = [...drafts].sort((a, b) => a.at - b.at)
	let v = 0
	while (v < value.length || waiting.length > 0) {
		if (waiting.length > 0 && (waiting[0]!.at <= rows.length || v >= value.length)) {
			const d = waiting.shift()!
			rows.push({ key: d.key, value: d.value, secret: d.secret })
		} else {
			const e = value[v++]!
			rows.push({ key: e.key, value: e.value, secret: e.secret === true })
		}
	}
	return rows.length === 0 ? [blank] : rows
}

/** The rows split back: the named ones are the app's, the rest stay drafts. */
const draftsOf = (rows: ReadonlyArray<Row>): ReadonlyArray<Draft> => rows.flatMap((r, at) => (named(r) ? [] : [{ at, ...r }]))

const changed = (rows: ReadonlyArray<Row>) => {
	const problems = envProblems(rows)
	return EnvEditorEvents.RequestedChange({
		value: rows.filter(named).map((r) => ({ key: r.key, value: r.value, ...(r.secret ? { secret: true } : {}) })),
		valid: problems.every((p) => p === null),
	})
}

/** Names and values, one row each: secrets hidden, a pasted .env file split into rows, mistakes marked. */
export const EnvEditor = /* @__PURE__ */ Html.component({
	name: "EnvEditor",
	props: EnvEditorProps,
	model: Schema.Struct({ drafts: Schema.Array(Draft), shown: Schema.Array(Schema.Number) }),
	message: EnvEditorMessage,
	events: EnvEditorEvents,
	reads: { locale: localeSource },
}).make({
	// the variables are the app's: drawn from `value`, changed only by asking; rows with no name yet
	// and which secrets are showing are the editor's own
	init: () => ({ drafts: [], shown: [] }),
	update: {
		ChangedKey: ($, { row, key }) => {
			const rows = rowsOf($.props.value, $.model.drafts).map((r, i) => (i === row ? { ...r, key } : r))
			return $.evolve({ drafts: draftsOf(rows) }).emit(changed(rows))
		},
		ChangedValue: ($, { row, value }) => {
			const rows = rowsOf($.props.value, $.model.drafts).map((r, i) => (i === row ? { ...r, value } : r))
			return $.evolve({ drafts: draftsOf(rows) }).emit(changed(rows))
		},
		ToggledShown: ($, { row }) => $.evolve({ shown: $.model.shown.includes(row) ? $.model.shown.filter((i) => i !== row) : [...$.model.shown, row] }),
		ToggledSecret: ($, { row }) => {
			const rows = rowsOf($.props.value, $.model.drafts).map((r, i) => (i === row ? { ...r, secret: !r.secret } : r))
			return $.evolve({ drafts: draftsOf(rows), shown: $.model.shown.filter((i) => i !== row) }).emit(changed(rows))
		},
		ClickedRemove: ($, { row }) => {
			const rows = rowsOf($.props.value, $.model.drafts).filter((_, i) => i !== row)
			const shown = $.model.shown.filter((i) => i !== row).map((i) => (i > row ? i - 1 : i))
			return $.evolve({ drafts: draftsOf(rows), shown }).emit(changed(rows))
		},
		ClickedAdd: ($) => {
			const rows = rowsOf($.props.value, $.model.drafts)
			return $.evolve({ drafts: [...draftsOf(rows), { at: rows.length, ...blank }] })
		},
		PastedFile: ($, { row, text }) => {
			const parsed = parseDotenv(text)
			if (parsed.length === 0) return $.model
			const added: ReadonlyArray<Row> = parsed.map((v) => ({ key: v.key, value: v.value, secret: v.secret === true }))
			// a pasted name already set replaces its value; the empty row pasted into is taken over
			const byKey = new Map(added.map((r) => [r.key, r]))
			const kept = rowsOf($.props.value, $.model.drafts)
				.filter((r, i) => !(i === row && r.key === "" && r.value === ""))
				.map((r) => {
					const replacement = byKey.get(r.key.trim())
					if (replacement === undefined) return r
					byKey.delete(r.key.trim())
					return { ...r, value: replacement.value, secret: r.secret || replacement.secret }
				})
			const rows = [...kept, ...added.filter((r) => byKey.has(r.key))]
			return $.evolve({ drafts: draftsOf(rows), shown: [] }).emit(changed(rows))
		},
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "env"
		const rows = rowsOf(props.value, model.drafts)
		const problems = envProblems(rows)
		const set = rows.filter(named)
		const secrets = set.filter((r) => r.secret).length
		return h.div.attrs(sx(styles.root)).onMount(HearPastes({})).children(
			h.div.attrs(sx(styles.head)).children(
				h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
				h.span.attrs({ role: "status", ...sx(styles.tally) }).children(
					countLabel(h, set.length, "variable", localeOf(h, props.locale)),
					secrets === 0 ? "" : ` · ${countLabel(h, secrets, "secret", localeOf(h, props.locale))}`,
				),
			),
			h.ul.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.rows) }).children(
				rows.map((row, i) => {
					const problem = problems[i] ?? null
					const shown = model.shown.includes(i)
					const errorId = `${base}-${i}-problem`
					const name = row.key.trim() === "" ? `row ${i + 1}` : row.key.trim()
					const keyBad = problem !== null && row.key.trim() !== ""
					// keyed by place, so a row keeps its fields (and focus) as its name comes and goes
					return h.li.key(String(i)).attrs(sx(styles.row)).children(
						Input(h, { size: "sm", invalid: keyBad, style: styles.key })
							.attrs({
								"aria-label": t(h, "envEditor.nameName", { name }),
								"data-env-key": String(i),
								placeholder: t(h, "envEditor.name"),
								autocomplete: "off",
								autocapitalize: "characters",
								spellcheck: "false",
								"aria-describedby": problem === null ? undefined : errorId,
							})
							.value(row.key)
							.on("input", ({ value }) => EnvEditorMessage.ChangedKey({ row: i, key: value })),
						Input(h, { size: "sm", invalid: problem !== null && row.key.trim() === "", style: styles.value })
							.attrs({
								type: row.secret && !shown ? "password" : "text",
								"aria-label": t(h, "envEditor.valueName", { name }),
								placeholder: t(h, "envEditor.value"),
								autocomplete: "off",
								spellcheck: "false",
							})
							.value(row.value)
							.on("input", ({ value }) => EnvEditorMessage.ChangedValue({ row: i, value })),
						h.div.attrs(sx(styles.actions)).children(
							row.secret
								? h.button
									.attrs({ type: "button", "aria-pressed": shown ? "true" : "false", "aria-label": t(h, "envEditor.showName", { name }), title: shown ? t(h, "envEditor.hideValue") : t(h, "envEditor.showValue"), ...sx(styles.icon) })
									.on("click", EnvEditorMessage.ToggledShown({ row: i }))
									.children(svg(h, eye))
								: null,
							h.button
								.attrs({ type: "button", "aria-pressed": row.secret ? "true" : "false", "aria-label": t(h, "envEditor.secretName", { name }), title: row.secret ? t(h, "envEditor.secretHiddenAfterSaving") : t(h, "envEditor.markAsSecret"), ...sx(styles.icon) })
								.on("click", EnvEditorMessage.ToggledSecret({ row: i }))
								.children(svg(h, lock)),
							h.button
								.attrs({ type: "button", "aria-label": t(h, "envEditor.removeName", { name }), title: t(h, "envEditor.remove"), ...sx(styles.icon) })
								.on("click", EnvEditorMessage.ClickedRemove({ row: i }))
								.children(svg(h, cross)),
						),
						problem === null ? null : h.p.attrs({ id: errorId, ...sx(styles.problem) }).children(problem),
					)
				}),
			),
			h.div.attrs(sx(styles.foot)).children(
				h.button.attrs({ type: "button", ...sx(styles.add) }).on("click", EnvEditorMessage.ClickedAdd()).children(svg(h, ["M8 3v10M3 8h10"]), t(h, "envEditor.addVariable")),
				h.p.attrs(sx(styles.hint)).children(...tParts(h, "envEditor.pasteFile", { file: h.span.attrs(sx(styles.code)).children(t(h, "envEditor.env")) })),
			),
		)
	},
})
