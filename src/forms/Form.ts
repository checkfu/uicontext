import { Command } from "effect/ui"
import { Effect, Option, Schema, SchemaAST, SchemaIssue } from "effect"
import { AsyncResult } from "effect/reactivity"

// Form: a form described by one Effect Schema. The Schema's encoded side is what the controls hold
// (strings for text, numbers as typed, rows as arrays), and its decoded side is what a submit hands
// over. Every rule lives in the Schema:
//
// - a field's checks (`Schema.isMaxLength(48)`, `Schema.isPattern(…)`) and their `message`
//   annotations give its errors; a check without one gets a plain default ("Use 48 characters or
//   fewer");
// - `title` and `description` annotations name the field in the error summary and under its label;
// - a field declared with `Schema.optionalKey` may stay empty; any other field is required;
// - checks on the whole struct (`.check(Schema.makeFilter(…))`) report against fields by `path`:
//   "the postcode doesn't match the country" lands on the postcode.
//
//   const Workspace = Form.make(Schema.Struct({
//     name: Schema.Trim.check(Schema.isNonEmpty({ message: "Name your workspace" })).annotate({ title: "Name" }),
//     slug: Schema.String.check(Schema.isPattern(/^[a-z0-9-]+$/, { message: "Use lowercase letters, numbers and dashes" })),
//   }))
//
// The Model keeps `Workspace.State`: the values as typed, the saved values they started from,
// which fields were left, how many submits were tried and the server's errors. Errors are never
// stored. `validate` derives them, with each field's state, the summary list, whether anything
// changed and the decoded value, so `view` and `update` call the same pure function.

/** A field's place in the values: "name", or "invites.r2.email" for a row's field, by the row's id. */
export type Path = string

/** What a form remembers. Nothing derived is kept. */
export interface FormState<Values> {
	readonly values: Values
	/** the values as last saved, which `dirty` compares against and Discard returns to */
	readonly initial: Values
	/** fields left at least once; a row's path covers every field in it */
	readonly touched: ReadonlyArray<Path>
	/** fields typed in since the last save; leaving one that wasn't shows nothing yet */
	readonly edited: ReadonlyArray<Path>
	/** submits tried since the last save; one or more shows every error */
	readonly submits: number
	/** the server's errors by path; "" holds one about the whole form */
	readonly rejected: { readonly [path: string]: string }
}

/** When a field starts showing its errors: once left (the default), as soon as it's edited, or on submit. */
export type FormMode = "onBlur" | "onChange" | "onSubmit"

/** A field as `validate` derives it. */
export interface FieldState {
	readonly path: Path
	readonly value: unknown
	/** every error the field has now, shown or not */
	readonly errors: ReadonlyArray<string>
	/** the error to show under the field: the first one, once the mode says it shows */
	readonly error: string | undefined
	/** an async check is running for its value */
	readonly checking: boolean
	/** an async check answered and found nothing wrong */
	readonly checked: boolean
	/** an empty value is an error */
	readonly required: boolean
	/** differs from the saved value */
	readonly dirty: boolean
	readonly touched: boolean
}

/** One line of the error summary. */
export interface FormError {
	readonly path: Path
	/** the field's title annotation, or its name */
	readonly label: string
	readonly message: string
}

export interface Validated<Values, Decoded> {
	/** the decoded value when every field passes and no check is running; gates the submit */
	readonly value: Option.Option<Decoded>
	readonly field: (path: Path) => FieldState
	/** the errors that show, in the Schema's order, the server's included */
	readonly errors: ReadonlyArray<FormError>
	/** an error about the whole form, from the server */
	readonly formError: string | undefined
	/** some field has an error, shown or not */
	readonly invalid: boolean
	/** some async check is running */
	readonly validating: boolean
	readonly dirty: boolean
	/** the top-level fields that differ from the saved values */
	readonly changed: ReadonlyArray<Extract<keyof Values, string>>
	/** whether every field under these paths passes: a wizard step's fields */
	readonly passes: (paths: ReadonlyArray<Path>) => boolean
	/** the first error under these paths that shows, to move focus to */
	readonly firstError: (paths?: ReadonlyArray<Path>) => Path | undefined
}

/** An async check's answer for a field: an AsyncResult of the errors it found. A query's result, mapped. */
export type Checks<Values> = {
	readonly [K in keyof Values]?: AsyncResult.AsyncResult<ReadonlyArray<string>, never> | undefined
}

// --- paths ----------------------------------------------------------------------------------------

type Json = unknown

const rowId = (row: Json): string | undefined =>
	typeof row === "object" && row !== null && "id" in row && typeof (row as { id: unknown }).id === "string" ? (row as { id: string }).id : undefined

/** The segment for an item of an array: the row's `id` when it has one, so paths survive a reorder. */
const segmentOf = (items: ReadonlyArray<Json>, index: number) => rowId(items[index]) ?? String(index)

const indexOf = (items: ReadonlyArray<Json>, segment: string) => {
	const byId = items.findIndex((row) => rowId(row) === segment)
	return byId >= 0 ? byId : /^\d+$/u.test(segment) ? Number(segment) : -1
}

export const getAt = (values: Json, path: Path): Json => {
	let at: Json = values
	for (const segment of path === "" ? [] : path.split(".")) {
		if (Array.isArray(at)) at = at[indexOf(at, segment)]
		else if (typeof at === "object" && at !== null) at = (at as Record<string, Json>)[segment]
		else return undefined
	}
	return at
}

export const setAt = <V>(values: V, path: Path, value: Json): V => {
	const go = (at: Json, segments: ReadonlyArray<string>): Json => {
		const [head, ...rest] = segments
		if (head === undefined) return value
		if (Array.isArray(at)) {
			const i = indexOf(at, head)
			if (i < 0) return at
			return at.map((item, j) => (j === i ? go(item, rest) : item))
		}
		const record = (typeof at === "object" && at !== null ? at : {}) as Record<string, Json>
		return { ...record, [head]: go(record[head], rest) }
	}
	return go(values, path === "" ? [] : path.split(".")) as V
}

/** " in row 2" for a field inside a list, so the summary tells one row's Email from another's. */
const rowOf = (values: Json, path: Path): string => {
	let at: Json = values
	let row = ""
	for (const segment of path.split(".")) {
		if (Array.isArray(at)) {
			const i = indexOf(at, segment)
			row = ` in row ${i + 1}`
			at = at[i]
		} else at = typeof at === "object" && at !== null ? (at as Record<string, Json>)[segment] : undefined
	}
	return row
}

/** Where a path sits on the page: its field's place in the Schema, then its row's place in each list. */
const rankOf = (values: Json, path: Path, names: ReadonlyArray<string>): ReadonlyArray<number> => {
	const segments = path.split(".")
	const rank = [names.indexOf(segments[0] ?? "")]
	let at: Json = values
	for (const segment of segments) {
		if (Array.isArray(at)) {
			const i = indexOf(at, segment)
			rank.push(i)
			at = at[i]
		} else at = typeof at === "object" && at !== null ? (at as Record<string, Json>)[segment] : undefined
	}
	return rank
}

const compareRanks = (a: ReadonlyArray<number>, b: ReadonlyArray<number>) => {
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		const d = (a[i] ?? -1) - (b[i] ?? -1)
		if (d !== 0) return d
	}
	return 0
}

/** `under("invites.r2", "invites.r2.email")`: the path is the prefix itself or inside it. */
export const under = (prefix: Path, path: Path) => path === prefix || path.startsWith(`${prefix}.`)

const isEmpty = (value: Json) =>
	value === null || value === undefined || (typeof value === "string" && value.trim() === "") || (Array.isArray(value) && value.length === 0)

const equal = (a: Json, b: Json): boolean => {
	if (a === b) return true
	if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => equal(x, b[i]))
	if (typeof a === "object" && typeof b === "object" && a !== null && b !== null) {
		const ka = Object.keys(a)
		const kb = Object.keys(b)
		return ka.length === kb.length && ka.every((k) => equal((a as Record<string, Json>)[k], (b as Record<string, Json>)[k]))
	}
	return false
}

// --- messages -------------------------------------------------------------------------------------

interface Problem {
	readonly path: Path
	readonly message: string
	/** written by the Schema's author, not a default */
	readonly authored: boolean
}

const count = (n: number) => new Intl.NumberFormat("en-US").format(n)

/** A plain sentence for a check that has no `message`, from what the check is. */
const defaultMessage = (annotations: Schema.Annotations.Filter | undefined, value: Json): string => {
	const representation = annotations?.["representation"] as { readonly id?: string; readonly payload?: Record<string, number> } | undefined
	const p = representation?.payload ?? {}
	const list = Array.isArray(value)
	switch (representation?.id) {
		case "effect/schema/isMinLength":
			return list ? `Add at least ${count(p["minLength"] ?? 1)}` : p["minLength"] === 1 ? "Required" : `Use at least ${count(p["minLength"] ?? 1)} characters`
		case "effect/schema/isMaxLength":
			return list ? `Add no more than ${count(p["maxLength"] ?? 0)}` : `Use ${count(p["maxLength"] ?? 0)} characters or fewer`
		case "effect/schema/isBetween":
			return `Enter a number from ${count(p["minimum"] ?? 0)} to ${count(p["maximum"] ?? 0)}`
		case "effect/schema/isGreaterThanOrEqualTo":
			return `Enter ${count(p["minimum"] ?? 0)} or more`
		case "effect/schema/isGreaterThan":
			return `Enter more than ${count(p["exclusiveMinimum"] ?? 0)}`
		case "effect/schema/isLessThanOrEqualTo":
			return `Enter ${count(p["maximum"] ?? 0)} or less`
		case "effect/schema/isLessThan":
			return `Enter less than ${count(p["exclusiveMaximum"] ?? 0)}`
		case "effect/schema/isInt":
			return "Enter a whole number"
		case "effect/schema/isFinite":
			return "Enter a number"
		case "effect/schema/isUnique":
			return "Each entry must be different"
		default:
			return "Check this value"
	}
}

const leafMessage = (issue: SchemaIssue.Issue): Omit<Problem, "path"> => {
	const own = "ast" in issue ? SchemaAST.resolve(issue.ast as SchemaAST.AST)?.["message"] : undefined
	const annotated = "annotations" in issue ? (issue.annotations as { message?: unknown } | undefined)?.message : undefined
	const message = typeof annotated === "string" ? annotated : typeof own === "string" ? own : undefined
	if (message !== undefined) return { message, authored: true }
	if (issue._tag === "MissingKey") return { message: "Required", authored: false }
	if (issue._tag === "InvalidType" || issue._tag === "AnyOf") {
		const ast = issue.ast as SchemaAST.AST
		if (ast._tag === "Number") return { message: "Enter a number", authored: false }
		if (ast._tag === "Literal" || ast._tag === "Union" || ast._tag === "Enum") return { message: "Choose an option", authored: false }
	}
	return { message: "Check this value", authored: false }
}

/** Every problem in an issue tree, by path from `base`, in plain words. */
const problemsOf = (issue: SchemaIssue.Issue, base: ReadonlyArray<string>, root: Json, override?: Omit<Problem, "path">): Array<Problem> => {
	switch (issue._tag) {
		case "Filter": {
			const own = issue.filter.annotations?.message
			if (override !== undefined || typeof own === "string") return problemsOf(issue.issue, base, root, override ?? { message: own as string, authored: true })
			// a filter's own words (`makeFilter` returning a sentence) win over the default for the check
			const inner = problemsOf(issue.issue, base, root)
			if (inner.some((p) => p.authored)) return inner
			return problemsOf(issue.issue, base, root, { message: defaultMessage(issue.filter.annotations, getAt(root, base.join("."))), authored: false })
		}
		case "Encoding":
			return problemsOf(issue.issue, base, root, override)
		case "Pointer": {
			// array indexes become row ids, so a row's error follows it when the rows move
			const segments = [...base]
			for (const key of issue.path) {
				const at = getAt(root, segments.join("."))
				segments.push(Array.isArray(at) && typeof key === "number" ? segmentOf(at, key) : String(key))
			}
			return problemsOf(issue.issue, segments, root, override)
		}
		case "Composite":
			return issue.issues.flatMap((inner) => problemsOf(inner, base, root, override))
		case "AnyOf":
			if (issue.issues.length > 0 && override === undefined) return issue.issues.slice(0, 1).flatMap((inner) => problemsOf(inner, base, root))
			return [{ path: base.join("."), ...(override ?? leafMessage(issue)) }]
		default:
			return [{ path: base.join("."), ...(override ?? leafMessage(issue)) }]
	}
}

// --- the form -------------------------------------------------------------------------------------

type Fields = Schema.Struct.Fields

/** What the controls hold: the encoded side, with every key present (an empty optional field holds ""). */
export type ValuesOf<S extends Schema.Struct<Fields>> = { readonly [K in keyof S["Encoded"]]-?: Typed<Exclude<S["Encoded"][K], undefined>> }

/** What a control can hold before the Schema accepts it: any string where a choice of strings is asked for, "" included. */
export type Typed<T> = T extends string
	? string
	: T extends ReadonlyArray<infer U>
		? ReadonlyArray<Typed<U>>
		: T extends object
			? { readonly [K in keyof T]-?: Typed<Exclude<T[K], undefined>> }
			: T

export interface FormOptions {
	/** when a field starts showing its errors; `onBlur` by default */
	readonly mode?: FormMode | undefined
}

const astOf = (schema: Schema.Top) => schema.ast

/** The AST under a path, through structs and arrays, for a nested field's title. */
const astAt = (ast: SchemaAST.AST, segments: ReadonlyArray<string>): SchemaAST.AST | undefined => {
	let at: SchemaAST.AST | undefined = ast
	for (const segment of segments) {
		if (at === undefined) return undefined
		if (at._tag === "Objects") at = at.propertySignatures.find((p) => p.name === segment)?.type
		else if (at._tag === "Arrays") at = at.rest[0] ?? at.elements[0]
		else return undefined
	}
	return at
}

/**
 * The paths under a value that are empty but may not be: every property not declared optional,
 * through structs and lists of rows. With the key's `messageMissingKey`, when it has one.
 */
const emptyRequired = (node: SchemaAST.AST, value: Json, base: ReadonlyArray<string>): Array<{ readonly path: Path; readonly missing: string | undefined }> => {
	const missingOf = (ast: SchemaAST.AST) => {
		const m = ast.context?.annotations?.messageMissingKey
		return typeof m === "string" ? m : undefined
	}
	if (isEmpty(value) && !Array.isArray(value)) return [{ path: base.join("."), missing: missingOf(node) }]
	if (node._tag === "Arrays" && Array.isArray(value)) {
		const item = node.rest[0]
		if (item === undefined) return []
		return value.flatMap((row, i) => emptyRequired(item, row, [...base, segmentOf(value, i)]))
	}
	if (node._tag === "Objects" && typeof value === "object" && value !== null) {
		return node.propertySignatures.flatMap((p) => {
			const at = (value as Record<string, Json>)[String(p.name)]
			if (SchemaAST.isOptional(p.type)) return []
			if (isEmpty(at) && !Array.isArray(at)) return [{ path: [...base, String(p.name)].join("."), missing: missingOf(p.type) }]
			return p.type._tag === "Arrays" || p.type._tag === "Objects" ? emptyRequired(p.type, at, [...base, String(p.name)]) : []
		})
	}
	return []
}

const runChecks = (checks: SchemaAST.Checks | undefined, input: Json, ast: SchemaAST.AST): Array<SchemaIssue.Issue> => {
	const out: Array<SchemaIssue.Issue> = []
	const go = (check: SchemaAST.Check<Json>) => {
		if (check._tag === "FilterGroup") return check.checks.forEach(go)
		try {
			const issue = check.run(input, ast, {})
			if (issue !== undefined) out.push(new SchemaIssue.Filter(check, issue))
		} catch {
			// a whole-form check that reads a field still being fixed waits for it
		}
	}
	checks?.forEach(go)
	return out
}

export const make = <S extends Schema.Struct<Fields>>(schema: S, options: FormOptions = {}) => {
	type Values = ValuesOf<S>
	type Decoded = S["Type"]
	type Name = Extract<keyof Values, string>
	type State = FormState<Values>
	const mode = options.mode ?? "onBlur"
	const names = Object.keys(schema.fields) as Array<Name>
	const ast = schema.ast as SchemaAST.Objects
	const optional = new Set(ast.propertySignatures.filter((p) => SchemaAST.isOptional(p.type)).map((p) => String(p.name)))
	const decoders = Object.fromEntries(
		names.map((name) => [name, Schema.decodeUnknownResult(schema.fields[name] as Schema.Codec<unknown, unknown>)]),
	) as Record<Name, (input: unknown, options?: SchemaAST.ParseOptions) => import("effect").Result.Result<unknown, Schema.SchemaError>>
	const decodeAll = Schema.decodeUnknownOption(schema as unknown as Schema.Codec<Decoded, unknown>)
	// what was typed needn't pass the Schema yet ("" for a choice not made), so the Model keeps the
	// values as plain JSON, and the Schema judges them in `validate`
	const encodedValues = Schema.Json as unknown as Schema.Codec<Values>

	const State = Schema.Struct({
		values: encodedValues,
		initial: encodedValues,
		touched: Schema.Array(Schema.String),
		edited: Schema.Array(Schema.String),
		submits: Schema.Number,
		rejected: Schema.Record(Schema.String, Schema.String),
	}) as unknown as Schema.Codec<State>

	/** The field's title annotation, or its name with the first letter raised. */
	const labelOf = (path: Path): string => {
		const segments = path.split(".")
		const titled = [...segments.keys()].reverse().map((i) => {
			const node = astAt(ast, segments.slice(0, i + 1))
			return node === undefined ? undefined : SchemaAST.resolveTitle(node)
		}).find((title) => title !== undefined)
		// the last segment that names a property, not a row
		const last = segments.findLast((_, i) => astAt(ast, segments.slice(0, i))?._tag === "Objects") ?? path
		return titled ?? last.charAt(0).toUpperCase() + last.slice(1).replaceAll(/([A-Z])/gu, " $1").toLowerCase()
	}

	/** Whether an empty value is an error for this top-level field. */
	const requiredOf = (name: Name) => !optional.has(name)

	const init = (values: Values): State => ({ values, initial: values, touched: [], edited: [], submits: 0, rejected: {} })

	const dropRejected = (rejected: State["rejected"], path: Path) =>
		Object.fromEntries(Object.entries(rejected).filter(([p]) => !under(path, p) && !under(p, path)))

	/** Sets a value, top-level or nested, and drops the server's errors for it. */
	const change = (state: State, path: Path, value: unknown): State => ({
		...state,
		values: setAt(state.values, path, value),
		rejected: dropRejected(state.rejected, path),
		touched: mode === "onChange" && !state.touched.includes(path) ? [...state.touched, path] : state.touched,
		edited: state.edited.includes(path) ? state.edited : [...state.edited, path],
	})

	/**
	 * Leaving a field shows its errors, once something was typed in it: tabbing through empty
	 * fields says nothing until a submit, and nothing appears under a field (moving the button
	 * below) as a press on Submit takes focus from it.
	 */
	const blur = (state: State, path: Path): State =>
		mode === "onSubmit" || !state.edited.some((e) => under(path, e)) || state.touched.some((t) => under(t, path))
			? state
			: { ...state, touched: [...state.touched, path] }

	/** Shows the errors under these paths, as a wizard step's Next does. */
	const touch = (state: State, paths: ReadonlyArray<Path>): State => ({
		...state,
		touched: [...state.touched, ...paths.filter((p) => !state.touched.includes(p))],
	})

	const submit = (state: State): State => ({ ...state, submits: state.submits + 1, rejected: dropRejected(state.rejected, "") })

	/** The server's errors by path, "" for the whole form. They show at once and stay until the field changes. */
	const reject = (state: State, errors: { readonly [path: string]: string }): State => ({ ...state, rejected: { ...state.rejected, ...errors } })

	/** After a save: the values become the saved ones, and nothing shows. */
	const saved = (state: State, values: Values = state.values): State => init(values)

	/** Back to the saved values. */
	const discard = (state: State): State => init(state.initial)

	const shows = (state: State, path: Path) => state.submits > 0 || state.touched.some((t) => under(t, path))

	/** `labels` names fields whose label changes with the values, such as a region that is a "State" in one country and a "County" in another. */
	const validate = (state: State, checks: Checks<Values> = {}, labels: { readonly [path: string]: string } = {}): Validated<Values, Decoded> => {
		const problems: Array<Problem> = []
		const partial: Record<string, unknown> = {}
		const input: Record<string, unknown> = {}
		const failed = new Set<string>()
		const pending = new Set<string>()
		const passed = new Set<string>()
		// an async check's answer shows as soon as it comes, as the server's errors do: it was asked for
		const answered = new Set<string>()
		for (const name of names) {
			const value = state.values[name] as unknown
			if (optional.has(name) && isEmpty(value)) continue
			input[name] = value
			const result = decoders[name](value, { errors: "all" })
			const found = result._tag === "Success" ? [] : problemsOf(result.failure.issue, [name], state.values)
			// an empty field that may not be empty, at any depth, says so: in the key's
			// `messageMissingKey`, the author's first message, or "… is required". A number decoded
			// from "" would otherwise pass as 0.
			const node = ast.propertySignatures.find((p) => p.name === name)?.type
			const empties = node === undefined ? [] : emptyRequired(node, value, [name])
			for (const empty of empties) {
				const first = found.find((p) => p.path === empty.path)
				const message = empty.missing ?? (first?.authored === true ? first.message : `${labelOf(empty.path)} is required`)
				for (let i = found.length - 1; i >= 0; i--) if (found[i]!.path === empty.path) found.splice(i, 1)
				found.push({ path: empty.path, message, authored: true })
			}
			if (found.length === 0) {
				partial[name] = result._tag === "Success" ? result.success : value
				continue
			}
			partial[name] = result._tag === "Success" ? result.success : value
			failed.add(name)
			if (isEmpty(value)) problems.push(...found.filter((p) => p.path === name))
			else {
				problems.push(...found)
				// a list's own checks ("no address twice") run even while one of its rows is wrong
				const node = ast.propertySignatures.find((p) => p.name === name)?.type
				if (node?._tag === "Arrays") {
					for (const issue of runChecks(node.checks, value, node)) {
						for (const problem of problemsOf(issue, [name], state.values)) {
							if (!problems.some((p) => under(p.path, problem.path) || under(problem.path, p.path))) problems.push(problem)
						}
					}
				}
			}
		}
		// checks on the whole struct run even while other fields are wrong; their errors land only on
		// fields that have none of their own
		for (const issue of runChecks(ast.checks, partial, ast)) {
			for (const problem of problemsOf(issue, [], state.values)) {
				if (!problems.some((p) => under(p.path, problem.path) || under(problem.path, p.path))) problems.push(problem)
			}
		}
		for (const name of names) {
			const check = checks[name]
			if (check === undefined || failed.has(name) || problems.some((p) => under(name, p.path)) || isEmpty(state.values[name])) continue
			if (AsyncResult.isSuccess(check) && !check.waiting) {
				if (check.value.length === 0) passed.add(name)
				for (const message of check.value) problems.push({ path: name, message, authored: true })
				if (check.value.length > 0) answered.add(name)
			} else if (!AsyncResult.isFailure(check)) pending.add(name)
		}
		for (const [path, message] of Object.entries(state.rejected)) {
			if (path !== "") problems.push({ path, message, authored: true })
		}
		const formError = state.rejected[""]
		const errorsAt = (path: Path) => problems.filter((p) => p.path === path).map((p) => p.message)
		const field = (path: Path): FieldState => {
			const errors = errorsAt(path)
			const top = path.split(".")[0] as Name
			const show = errors.length > 0 && (shows(state, path) || state.rejected[path] !== undefined || answered.has(path))
			return {
				path,
				value: getAt(state.values, path),
				errors,
				error: show ? errors[0] : undefined,
				checking: path === top && pending.has(top),
				checked: path === top && passed.has(top),
				required: path === top ? requiredOf(top) : false,
				dirty: !equal(getAt(state.values, path), getAt(state.initial, path)),
				touched: state.touched.some((t) => under(t, path)),
			}
		}
		const seen = new Set<string>()
		const errors: Array<FormError> = []
		for (const p of problems) {
			if (seen.has(p.path) || !(shows(state, p.path) || state.rejected[p.path] !== undefined || answered.has(p.path))) continue
			seen.add(p.path)
			errors.push({ path: p.path, label: labels[p.path] ?? `${labelOf(p.path)}${rowOf(state.values, p.path)}`, message: p.message })
		}
		// the summary reads in the form's order, whatever found each error first
		const order = (path: Path) => rankOf(state.values, path, names)
		errors.sort((a, b) => compareRanks(order(a.path), order(b.path)))
		const changed = names.filter((name) => !equal(state.values[name], state.initial[name]))
		const ready = problems.length === 0 && pending.size === 0 && formError === undefined
		return {
			value: ready ? decodeAll(input) : Option.none(),
			field,
			errors,
			formError,
			invalid: problems.length > 0,
			validating: pending.size > 0,
			dirty: changed.length > 0,
			changed,
			passes: (paths) => !problems.some((p) => paths.some((prefix) => under(prefix, p.path))) && !paths.some((prefix) => pending.has(prefix)),
			firstError: (paths) => {
				const all = problems.map((p) => p.path).sort((a, b) => compareRanks(order(a), order(b)))
				return paths === undefined ? all[0] : all.find((path) => paths.some((prefix) => under(prefix, path)))
			},
		}
	}

	/** Whether a field passes its own checks, to enable the query behind its async check. */
	const passes = (state: State, name: Name) => {
		const value = state.values[name] as unknown
		return !isEmpty(value) && decoders[name](value)._tag === "Success"
	}

	return { schema, State, names, labelOf, init, change, blur, touch, submit, reject, saved, discard, validate, passes }
}

export type Form<S extends Schema.Struct<Fields>> = ReturnType<typeof make<S>>

// --- rows -----------------------------------------------------------------------------------------

/** Adds a row at the end of the array at `path`. */
export const addRow = <V>(state: FormState<V>, path: Path, row: { readonly id: string }): FormState<V> => {
	const rows = (getAt(state.values, path) ?? []) as ReadonlyArray<Json>
	return { ...state, values: setAt(state.values, path, [...rows, row]) }
}

/** Removes the row with this id, and what was remembered about it. */
export const removeRow = <V>(state: FormState<V>, path: Path, id: string): FormState<V> => {
	const rows = (getAt(state.values, path) ?? []) as ReadonlyArray<Json>
	const prefix = `${path}.${id}`
	return {
		...state,
		values: setAt(state.values, path, rows.filter((row) => rowId(row) !== id)),
		touched: state.touched.filter((t) => !under(prefix, t)),
		edited: state.edited.filter((e) => !under(prefix, e)),
		rejected: Object.fromEntries(Object.entries(state.rejected).filter(([p]) => !under(prefix, p))),
	}
}

/** Moves the row with this id to `to`, clamped to the list. */
export const moveRow = <V>(state: FormState<V>, path: Path, id: string, to: number): FormState<V> => {
	const rows = [...((getAt(state.values, path) ?? []) as ReadonlyArray<Json>)]
	const from = rows.findIndex((row) => rowId(row) === id)
	if (from < 0) return state
	const target = Math.max(0, Math.min(rows.length - 1, to))
	if (target === from) return state
	const [row] = rows.splice(from, 1)
	rows.splice(target, 0, row)
	return { ...state, values: setAt(state.values, path, rows) }
}

// --- ids and focus --------------------------------------------------------------------------------

/** The control's id for a path, so a label, the summary's link and focus all find it. */
export const fieldId = (form: string, path: Path) => `${form}-${path.replaceAll(".", "-")}`

const FocusField = /* @__PURE__ */ Command.make("Form.FocusField", { args: { id: Schema.String } }, ({ id }) =>
	Effect.sync(() => {
		const element = document.getElementById(id)
		// a group's id is on its wrapper: focus the first control inside it
		const target = element instanceof HTMLElement && element.matches("input, select, textarea, button, [tabindex]")
			? element
			: element?.querySelector<HTMLElement>("input, select, textarea, button, [tabindex]")
		target?.focus()
		target?.scrollIntoView({ block: "center", behavior: "auto" })
	}),
)

/** Focuses a field's control after the render, and scrolls it into the middle of the view. */
export const focusField = (form: string, path: Path) => FocusField.make({ id: fieldId(form, path) }).pipe(Command.asNoop)

/** Focuses the element with this id after the render: a wizard step's heading. */
export const focusId = (id: string) => FocusField.make({ id }).pipe(Command.asNoop)
