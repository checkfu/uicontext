import { Component, UiSchema, type View } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ButtonLabel } from "./Button.ts"
import { CopyButton } from "./CopyButton.ts"
import { direction, inlineKey } from "./Direction.ts"
import { formatNumber } from "./domain/Format.ts"
import { Input, Select } from "./FormControls.ts"
import { ShowText } from "./ShowText.ts"
import { sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight, family, state } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"
import { labels, localeOf, localeSource } from "./Locale.ts"
import { requestBuilderLabels } from "./locale/en/requestBuilder.ts"

const { t } = labels(requestBuilderLabels)

// RequestBuilder: an HTTP request to try out and its response: a webhook's test send, an API
// console in a developer portal, an agent tool's request checked by hand. The method, the URL and
// Send on one line (Ctrl or Cmd with Enter sends from anywhere in it); query parameters, headers
// and the body under tabs. Parameters and the URL stay in step: type `?limit=20` and a row
// appears; untick a row and it leaves the URL. `{{name}}` takes a value from `variables`, and the
// URL as it will be sent shows under the field. The app does the sending and passes the response
// back: status, time, size, headers and a body, formatted when it's JSON. Copy as curl gives the
// request to a terminal.
//
//   RequestBuilder(h, { props: { label: "Create a customer", value: request, variables: env,
//     response: model.response, sending: model.sending },
//     onEmit: { RequestedChange: ({ value }) => Msg.Edited({ request: value }),
//       RequestedSend: ({ value }) => Msg.Send({ request: value }) } })
//
// `toCurl`, `withQuery` and `resolveVariables` work alone, for a docs page or a test.

export const HttpMethod = /* @__PURE__ */ Schema.Literals(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])
export type HttpMethod = typeof HttpMethod.Type

export const KeyValue = /* @__PURE__ */ Schema.Struct({ key: Schema.String, value: Schema.String, enabled: Schema.Boolean })
export type KeyValue = typeof KeyValue.Type

export const HttpRequest = /* @__PURE__ */ Schema.Struct({
	method: HttpMethod,
	/** With or without its query string; the params follow it. */
	url: Schema.String,
	headers: Schema.Array(KeyValue),
	body: Schema.String,
})
export type HttpRequest = typeof HttpRequest.Type

export const HttpResponse = /* @__PURE__ */ Schema.Struct({
	status: Schema.Number,
	statusText: Schema.optional(Schema.String),
	timeMs: Schema.Number,
	sizeBytes: Schema.optional(Schema.Number),
	headers: Schema.Array(Schema.Tuple([Schema.String, Schema.String])),
	body: Schema.String,
})
export type HttpResponse = typeof HttpResponse.Type

/** `{{name}}` replaced with its value; names without one are left as they are. */
export const resolveVariables = (text: string, variables: Readonly<Record<string, string>>): string =>
	text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (all, name: string) => variables[name] ?? all)

/** The names a text uses that `variables` doesn't have. */
export const unknownVariables = (text: string, variables: Readonly<Record<string, string>>): ReadonlyArray<string> =>
	[...new Set([...text.matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g)].map((m) => m[1]!))].filter((n) => variables[n] === undefined)

const decode = (s: string) => {
	try {
		return decodeURIComponent(s.replace(/\+/g, " "))
	} catch {
		return s
	}
}
// encodes what a URL can't carry, but leaves {{variables}} readable
const encode = (s: string) => s.split(/(\{\{[^}]*\}\})/).map((part, i) => (i % 2 === 1 ? part : encodeURIComponent(part))).join("")

/** The URL's query parameters, in order. */
export const parseQuery = (url: string): ReadonlyArray<KeyValue> => {
	const q = url.indexOf("?")
	if (q === -1) return []
	const hash = url.indexOf("#", q)
	return url
		.slice(q + 1, hash === -1 ? undefined : hash)
		.split("&")
		.filter((part) => part !== "")
		.map((part) => {
			const eq = part.indexOf("=")
			return { key: decode(eq === -1 ? part : part.slice(0, eq)), value: eq === -1 ? "" : decode(part.slice(eq + 1)), enabled: true }
		})
}

/** The URL with its query string rebuilt from the enabled params. */
export const withQuery = (url: string, params: ReadonlyArray<KeyValue>): string => {
	const q = url.indexOf("?")
	const hashAt = url.indexOf("#")
	const base = url.slice(0, q === -1 ? (hashAt === -1 ? undefined : hashAt) : q)
	const hash = hashAt === -1 ? "" : url.slice(hashAt)
	const query = params.filter((p) => p.enabled && p.key !== "").map((p) => `${encode(p.key)}=${encode(p.value)}`).join("&")
	return `${base}${query === "" ? "" : `?${query}`}${hash}`
}

const shellQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

/** The request as a curl command, with variables filled in. */
export const toCurl = (request: HttpRequest, variables: Readonly<Record<string, string>> = {}): string => {
	const lines = [`curl -X ${request.method} ${shellQuote(resolveVariables(request.url, variables))}`]
	for (const h of request.headers) if (h.enabled && h.key !== "") lines.push(`  -H ${shellQuote(`${h.key}: ${resolveVariables(h.value, variables)}`)}`)
	if (request.body.trim() !== "" && request.method !== "GET" && request.method !== "HEAD") lines.push(`  --data ${shellQuote(resolveVariables(request.body, variables))}`)
	return lines.join(" \\\n")
}

const jsonProblem = (text: string): string | null => {
	if (text.trim() === "") return null
	try {
		JSON.parse(text)
		return null
	} catch (e) {
		return e instanceof Error ? e.message : "Not valid JSON"
	}
}

export const RequestBuilderProps = /* @__PURE__ */ Schema.Struct({
	/** What the request is: "Create a customer". */
	label: Schema.String,
	/** The request; the app keeps it and hears each change. */
	value: HttpRequest,
	/** Values for `{{name}}` in the URL, headers and body. */
	variables: Schema.optional(Schema.Record(Schema.String, Schema.String)),
	/** The last response, from the app. */
	response: Schema.optional(Schema.NullOr(HttpResponse)),
	/** A send is under way: Send waits. */
	sending: Schema.optional(Schema.Boolean),
	/** Starts the ids inside it, unique on the page; "request" by default. */
	id: Schema.optional(Schema.String),
	/** For the numbers; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type RequestBuilderProps = typeof RequestBuilderProps.Type

export const RequestBuilderEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** The request changed. */
	RequestedChange: { value: HttpRequest },
	/** Send was pressed: the request as it stands, variables not yet filled in. */
	RequestedSend: { value: HttpRequest },
})

const Tab = /* @__PURE__ */ Schema.Literals(["params", "headers", "body"])
type Tab = typeof Tab.Type
const ResponseTab = /* @__PURE__ */ Schema.Literals(["body", "headers"])

const List = /* @__PURE__ */ Schema.Literals(["params", "headers"])
type List = typeof List.Type

const RequestBuilderMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedMethod: { method: Schema.String },
	ChangedUrl: { url: Schema.String },
	PickedTab: { tab: Tab },
	PressedTabKey: { key: Schema.String, from: Tab },
	PickedResponseTab: { tab: ResponseTab },
	ChangedRow: { list: List, index: Schema.Number, key: Schema.optional(Schema.String), value: Schema.optional(Schema.String), enabled: Schema.optional(Schema.Boolean) },
	ClickedRemoveRow: { list: List, index: Schema.Number },
	ChangedBody: { body: Schema.String },
	ClickedFormat: {},
	ClickedSend: {},
})

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.md, minInlineSize: 0, containerType: "inline-size", inlineSize: "100%" },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	line: { display: "grid", gridTemplateColumns: { default: "7.5rem minmax(0, 1fr) auto", "@container (max-width: 480px)": "6.5rem minmax(0, 1fr)" }, gap: space.sm, alignItems: "center" },
	method: { fontFamily: family.mono, fontWeight: weight.semibold },
	url: { fontFamily: family.mono, direction: "ltr" },
	send: {
		position: "relative",
		minBlockSize: density.control,
		paddingInline: space.lg,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: color.accent, ":disabled": color.raised },
		color: { default: color.accentFg, ":disabled": color.muted },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.semibold,
		cursor: { default: "pointer", ":disabled": "progress" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
		gridColumnStart: { default: null, "@container (max-width: 480px)": "1" },
		gridColumnEnd: { default: null, "@container (max-width: 480px)": "-1" },
	},
	resolved: { margin: 0, fontFamily: family.mono, fontSize: font.xs, color: color.muted, overflowWrap: "anywhere", direction: "ltr", textAlign: "start" },
	unknown: { color: color.danger },
	tabs: { display: "flex", gap: space.md, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, overflowX: "auto", overscrollBehavior: "contain" },
	tab: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		minInlineSize: { default: null, "@media (pointer: coarse)": 44 },
		justifyContent: "center",
		paddingInline: space.xxs,
		borderWidth: 0,
		borderBlockEndWidth: space.xxs,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: { default: "transparent", ":is([aria-selected=true], [aria-pressed=true])": color.fg },
		backgroundColor: "transparent",
		color: { default: color.muted, ":is([aria-selected=true], [aria-pressed=true])": color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	tabCount: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	panel: { display: "grid", gap: space.sm, minInlineSize: 0 },
	rows: { display: "grid", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	row: { display: "grid", gridTemplateColumns: `auto minmax(0, 2fr) minmax(0, 3fr) ${density.control}`, gap: space.sm, alignItems: "center" },
	check: { inlineSize: 16, blockSize: 16, margin: 0, accentColor: color.fg },
	mono: { fontFamily: family.mono },
	icon: {
		position: "relative",
		display: "inline-grid",
		placeItems: "center",
		inlineSize: density.control,
		blockSize: density.control,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	body: {
		boxSizing: "border-box",
		inlineSize: "100%",
		minBlockSize: `calc(${density.row} * 4.5)`,
		resize: "vertical",
		padding: space.sm,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus-visible": color.fg },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: family.mono,
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		lineHeight: leading.body,
		outline: { default: "none", ":focus-visible": "2px solid transparent" },
		direction: "ltr",
		tabSize: 2,
	},
	bodyFoot: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm, fontSize: font.xs },
	problem: { margin: 0, color: color.danger },
	ok: { margin: 0, color: color.muted },
	small: {
		position: "relative",
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: { default: "pointer", ":disabled": "default" },
		opacity: { default: 1, ":disabled": state.disabled },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	response: { display: "grid", gap: space.sm, padding: space.md, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, minInlineSize: 0 },
	responseHead: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, fontSize: font.sm },
	status: { display: "inline-flex", alignItems: "center", paddingInline: space.sm, borderRadius: corner.tag, fontFamily: family.mono, fontSize: font.sm, fontWeight: weight.semibold },
	s2: { color: color.success, backgroundColor: tint.successWash },
	s3: { color: color.info, backgroundColor: tint.infoWash },
	s4: { color: color.warning, backgroundColor: tint.warningSoft },
	s5: { color: color.danger, backgroundColor: tint.dangerWash },
	fact: { color: color.muted, fontVariantNumeric: "tabular-nums", unicodeBidi: "plaintext" },
	grow: { flexGrow: 1 },
	pre: { margin: 0, padding: space.md, maxBlockSize: `calc(${density.row} * 9)`, overflow: "auto", overscrollBehavior: "contain", borderRadius: corner.control, backgroundColor: color.app, fontFamily: family.mono, fontSize: font.xs, lineHeight: leading.prose, whiteSpace: "pre-wrap", overflowWrap: "anywhere", direction: "ltr", textAlign: "start" },
	headerList: { display: "grid", gridTemplateColumns: "max-content minmax(0, 1fr)", columnGap: space.lg, rowGap: space.xs, margin: 0, fontFamily: family.mono, fontSize: font.xs, direction: "ltr" },
	headerKey: { color: color.muted },
	headerValue: { margin: 0, color: color.fg, overflowWrap: "anywhere" },
	waiting: { margin: 0, padding: space.md, fontSize: font.sm, color: color.muted, borderWidth: stroke.hairline, borderStyle: "dashed", borderColor: color.line, borderRadius: corner.card },
})

const methods: ReadonlyArray<HttpMethod> = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]
const tabs: ReadonlyArray<Tab> = ["params", "headers", "body"]
const TabButton = /* @__PURE__ */ Html.ref("RequestBuilder.tab", "button")
const silent = () => Component.noop
const tabNames: Record<Tab, string> = { params: "Params", headers: "Headers", body: "Body" }

/** The rows with an empty one kept at the end, so there's always one to type into. */
const withBlank = (rows: ReadonlyArray<KeyValue>) => (rows.length > 0 && rows.at(-1)!.key === "" && rows.at(-1)!.value === "" ? rows : [...rows, { key: "", value: "", enabled: true }])
const filled = (rows: ReadonlyArray<KeyValue>) => rows.filter((r) => r.key !== "" || r.value !== "")

/** A switched-off param: not in the URL, kept here at its place in the list. */
const OffParam = /* @__PURE__ */ Schema.Struct({ at: Schema.Number, key: Schema.String, value: Schema.String })
type OffParam = typeof OffParam.Type

const requestOf = (props: RequestBuilderProps): HttpRequest => ({ ...props.value, headers: filled(props.value.headers) })

/** The params as rows: the URL's, with the switched-off ones at their places. */
const paramsOf = (url: string, off: ReadonlyArray<OffParam>): ReadonlyArray<KeyValue> => {
	const on = parseQuery(url)
	const rows: Array<KeyValue> = []
	const waiting = [...off].sort((a, b) => a.at - b.at)
	let v = 0
	while (v < on.length || waiting.length > 0) {
		if (waiting.length > 0 && (waiting[0]!.at <= rows.length || v >= on.length)) {
			const { key, value } = waiting.shift()!
			rows.push({ key, value, enabled: false })
		} else rows.push(on[v++]!)
	}
	return rows
}

const offOf = (rows: ReadonlyArray<KeyValue>): ReadonlyArray<OffParam> => rows.flatMap((r, at) => (r.enabled ? [] : [{ at, key: r.key, value: r.value }]))

const bytes = (n: number, locale: string | undefined) =>
	n < 1024 ? `${formatNumber(n, locale)} B` : n < 1024 * 1024 ? `${formatNumber(n / 1024, locale, { maximumFractionDigits: 1 })} KB` : `${formatNumber(n / 1024 / 1024, locale, { maximumFractionDigits: 1 })} MB`

const pretty = (body: string) => {
	try {
		return JSON.stringify(JSON.parse(body), null, 2)
	} catch {
		return body
	}
}

/** An HTTP request to edit and send, with its params in step with the URL, and the response the app passes back. */
export const RequestBuilder = /* @__PURE__ */ Html.component({
	name: "RequestBuilder",
	props: RequestBuilderProps,
	model: Schema.Struct({
		// the request is the app's: drawn from `value`, changed only by asking. Params switched off
		// aren't in its URL, so they're kept here
		off: Schema.Array(OffParam),
		tab: Tab,
		responseTab: ResponseTab,
	}),
	message: RequestBuilderMessage,
	events: RequestBuilderEvents,
	reads: { locale: localeSource, direction },
}).make({
	init: ({ props }) => ({
		off: [],
		tab: props.value.body.trim() !== "" && props.value.method !== "GET" ? "body" : "params",
		responseTab: "body",
	}),
	update: {
		PickedMethod: ($, { method }) => {
			if (!Schema.is(HttpMethod)(method)) return $.model
			return $.emit(RequestBuilderEvents.RequestedChange({ value: { ...requestOf($.props), method } }))
		},
		ChangedUrl: ($, { url }) => {
			// rows typed into the URL replace the enabled ones; the switched-off ones stay, after them
			const on = parseQuery(url).length
			const off = paramsOf($.props.value.url, $.model.off).filter((p) => !p.enabled).map((p, i) => ({ at: on + i, key: p.key, value: p.value }))
			return $.evolve({ off }).emit(RequestBuilderEvents.RequestedChange({ value: { ...requestOf($.props), url } }))
		},
		PickedTab: ($, { tab }) => $.evolve({ tab }),
		PressedTabKey: ($, { key, from }) => {
			const k = inlineKey(key, $.reads.direction)
			const at = tabs.indexOf(from)
			const to = k === "ArrowRight" ? (at + 1) % tabs.length : k === "ArrowLeft" ? (at + tabs.length - 1) % tabs.length : k === "Home" ? 0 : k === "End" ? tabs.length - 1 : -1
			return to === -1 ? $.model : $.evolve({ tab: tabs[to]! }).run(HtmlCommand.focus(TabButton.at(tabs[to]!), silent))
		},
		PickedResponseTab: ($, { tab }) => $.evolve({ responseTab: tab }),
		ChangedRow: ($, { list, index, key, value, enabled }) => {
			const now = requestOf($.props)
			const rows = [...withBlank(list === "params" ? paramsOf(now.url, $.model.off) : now.headers)]
			const row = rows[index]
			if (row === undefined) return $.model
			rows[index] = { key: key ?? row.key, value: value ?? row.value, enabled: enabled ?? row.enabled }
			const kept = filled(rows)
			if (list === "headers") return $.emit(RequestBuilderEvents.RequestedChange({ value: { ...now, headers: kept } }))
			return $.evolve({ off: offOf(kept) }).emit(RequestBuilderEvents.RequestedChange({ value: { ...now, url: withQuery(now.url, kept) } }))
		},
		ClickedRemoveRow: ($, { list, index }) => {
			const now = requestOf($.props)
			const rows = filled(list === "params" ? paramsOf(now.url, $.model.off) : now.headers).filter((_, i) => i !== index)
			if (list === "headers") return $.emit(RequestBuilderEvents.RequestedChange({ value: { ...now, headers: rows } }))
			return $.evolve({ off: offOf(rows) }).emit(RequestBuilderEvents.RequestedChange({ value: { ...now, url: withQuery(now.url, rows) } }))
		},
		ChangedBody: ($, { body }) => $.emit(RequestBuilderEvents.RequestedChange({ value: { ...requestOf($.props), body } })),
		ClickedFormat: ($) => {
			const now = requestOf($.props)
			if (jsonProblem(now.body) !== null) return $.model
			return $.emit(RequestBuilderEvents.RequestedChange({ value: { ...now, body: pretty(now.body) } }))
		},
		ClickedSend: ($) => ($.props.sending === true ? $.model : $.emit(RequestBuilderEvents.RequestedSend({ value: requestOf($.props) }))),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "request"
		const vars = props.variables ?? {}
		const req = requestOf(props)
		const params = paramsOf(req.url, model.off)
		const resolved = resolveVariables(req.url, vars)
		const missing = unknownVariables(`${req.url} ${req.headers.map((x) => x.value).join(" ")} ${req.body}`, vars)
		const problem = jsonProblem(req.body)
		const sending = props.sending === true
		const response = props.response ?? null
		const send = ({ key, ctrl, meta }: { readonly key: string; readonly ctrl: boolean; readonly meta: boolean }) => (key === "Enter" && (ctrl || meta) ? RequestBuilderMessage.ClickedSend() : undefined)
		const enabledParams = params.filter((p) => p.enabled && p.key !== "").length
		const enabledHeaders = req.headers.filter((x) => x.enabled && x.key !== "").length
		const counts: Record<Tab, string> = { params: enabledParams === 0 ? "" : String(enabledParams), headers: enabledHeaders === 0 ? "" : String(enabledHeaders), body: req.body.trim() === "" ? "" : "•" }
		const rowsFor = (list: List) => {
			const rows = withBlank(list === "params" ? params : req.headers)
			const noun = list === "params" ? "parameter" : "header"
			return h.ul.attrs({ "aria-label": list === "params" ? t(h, "requestBuilder.queryParameters") : t(h, "requestBuilder.headers"), ...sx(styles.rows) }).children(
				rows.map((r, i) => {
					const last = i === rows.length - 1
					const name = r.key === "" ? `${noun} ${i + 1}` : r.key
					return h.li.key(`${list}${i}`).attrs(sx(styles.row)).children(
						h.input
							.attrs({ type: "checkbox", "aria-label": t(h, "requestBuilder.sendName", { name }), ...sx(styles.check) })
							.checked(r.enabled)
							.disabled(last)
							.on("change", ({ checked }) => RequestBuilderMessage.ChangedRow({ list, index: i, enabled: checked })),
						Input(h, { size: "sm", style: styles.mono })
							.attrs({ "aria-label": t(h, "requestBuilder.nameName", { name }), placeholder: list === "params" ? t(h, "requestBuilder.name") : t(h, "requestBuilder.header"), autocomplete: "off", spellcheck: "false" })
							.value(r.key)
							.on("input", ({ value }) => RequestBuilderMessage.ChangedRow({ list, index: i, key: value })),
						Input(h, { size: "sm", style: styles.mono })
							.attrs({ "aria-label": t(h, "requestBuilder.valueName", { name }), placeholder: t(h, "requestBuilder.value"), autocomplete: "off", spellcheck: "false" })
							.value(r.value)
							.on("input", ({ value }) => RequestBuilderMessage.ChangedRow({ list, index: i, value })),
						last
							? h.span
							: h.button
								.attrs({ type: "button", "aria-label": t(h, "requestBuilder.removeName", { name }), title: t(h, "requestBuilder.remove"), ...sx(styles.icon) })
								.on("click", RequestBuilderMessage.ClickedRemoveRow({ list, index: i }))
								.children(h.svg.attrs({ viewBox: "0 0 16 16", width: "16", height: "16", fill: "none", "aria-hidden": "true" }).children(h.path.attrs({ d: "M4 4l8 8M12 4l-8 8", stroke: "currentColor", "stroke-width": "1.4", "stroke-linecap": "round" }))),
					)
				}),
			)
		}
		const statusStyle = response === null ? null : response.status >= 500 ? styles.s5 : response.status >= 400 ? styles.s4 : response.status >= 300 ? styles.s3 : styles.s2
		const responseHeaders: ReadonlyArray<View.Content<typeof RequestBuilderMessage.Type>> = response === null ? [] : response.headers.flatMap(([k, v], i) => [
			h.dt.key(`k${i}`).attrs(sx(styles.headerKey)).children(k),
			h.dd.key(`v${i}`).attrs(sx(styles.headerValue)).children(v),
		])
		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).on("keydown", send).children(
			h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
			h.div.attrs(sx(styles.line)).children(
				Select(h, { style: styles.method })
					.attrs({ "aria-label": t(h, "requestBuilder.method") })
					.value(req.method)
					.on("change", ({ value }) => RequestBuilderMessage.PickedMethod({ method: value }))
					.children(methods.map((m) => h.option.key(m).attrs({ value: m }).children(m))),
				Input(h, { style: styles.url })
					.attrs({ type: "text", inputmode: "url", "aria-label": t(h, "requestBuilder.url"), "aria-describedby": `${base}-resolved`, placeholder: t(h, "requestBuilder.httpsApiExampleCom"), autocomplete: "off", spellcheck: "false" })
					.value(req.url)
					.on("input", ({ value }) => RequestBuilderMessage.ChangedUrl({ url: value })),
				h.button
					.attrs({ type: "button", "aria-keyshortcuts": "Control+Enter Meta+Enter", ...sx(styles.send) })
					.disabled(sending)
					.on("click", RequestBuilderMessage.ClickedSend())
					.children(ButtonLabel(h, sending, t(h, "requestBuilder.send"), t(h, "requestBuilder.sending"))),
			),
			h.p.attrs({ id: `${base}-resolved`, ...sx(styles.resolved, missing.length > 0 && styles.unknown) }).children(
				missing.length > 0 ? t(h, "requestBuilder.noValueForJoin", { join: missing.map((n) => `{{${n}}}`).join(", ") }) : (resolved === req.url ? "" : resolved),
			),
			h.div.attrs({ role: "tablist", "aria-label": t(h, "requestBuilder.request"), ...sx(styles.tabs) }).children(
				tabs.map((t) =>
					h.button
						.key(t)
						.ref(TabButton.at(t))
						.attrs({ type: "button", role: "tab", id: `${base}-tab-${t}`, "aria-selected": model.tab === t ? "true" : "false", "aria-controls": `${base}-panel`, tabindex: model.tab === t ? "0" : "-1", ...sx(styles.tab) })
						.on("click", RequestBuilderMessage.PickedTab({ tab: t }))
						.on("keydown", ({ key }) => (key.startsWith("Arrow") || key === "Home" || key === "End" ? RequestBuilderMessage.PressedTabKey({ key, from: t }) : undefined), { preventDefault: true })
						.children(tabNames[t], counts[t] === "" ? null : h.span.attrs(sx(styles.tabCount)).children(counts[t]))),
			),
			h.div.attrs({ id: `${base}-panel`, role: "tabpanel", "aria-labelledby": `${base}-tab-${model.tab}`, ...sx(styles.panel) }).children(
				model.tab === "params"
					? rowsFor("params")
					: model.tab === "headers"
					? rowsFor("headers")
					: h.div.attrs(sx(styles.panel)).children(
						h.textarea
							.attrs({ "aria-label": t(h, "requestBuilder.body"), rows: "8", spellcheck: "false", placeholder: "{ }", "aria-invalid": problem === null ? undefined : "true", "aria-describedby": `${base}-body-note`, ...sx(styles.body) })
							.value(req.body)
							.onMount(ShowText({ value: req.body }))
							.on("input", ({ value }) => RequestBuilderMessage.ChangedBody({ body: value })),
						h.div.attrs(sx(styles.bodyFoot)).children(
							h.p.attrs({ id: `${base}-body-note`, ...sx(problem === null ? styles.ok : styles.problem) }).children(problem === null ? (req.body.trim() === "" ? t(h, "requestBuilder.noBody") : t(h, "requestBuilder.validJson")) : problem),
							h.button.attrs({ type: "button", ...sx(styles.small) }).disabled(problem !== null || req.body.trim() === "").on("click", RequestBuilderMessage.ClickedFormat()).children(t(h, "requestBuilder.format")),
						),
					),
			),
			h.div.attrs({ "aria-live": "polite", ...sx(styles.panel) }).children(
				response === null
					? h.p.attrs(sx(styles.waiting)).children(sending ? t(h, "requestBuilder.sending") : t(h, "requestBuilder.sendTheRequestTo"))
					: h.section.attrs({ "aria-label": t(h, "requestBuilder.response"), ...sx(styles.response) }).children(
						h.div.attrs(sx(styles.responseHead)).children(
							h.span.attrs(sx(styles.status, statusStyle)).children(`${response.status}${response.statusText === undefined ? "" : ` ${response.statusText}`}`),
							h.span.attrs(sx(styles.fact)).children(t(h, "requestBuilder.formatnumberMs", { formatNumber: formatNumber(response.timeMs, localeOf(h, props.locale), { maximumFractionDigits: 0 }) })),
							response.sizeBytes === undefined ? null : h.span.attrs(sx(styles.fact)).children(bytes(response.sizeBytes, localeOf(h, props.locale))),
							h.span.attrs(sx(styles.grow)),
							CopyButton(h, { key: "curl", props: { value: toCurl(req, vars), label: t(h, "requestBuilder.copyAsCurl") } }),
						),
						h.div.attrs({ role: "group", "aria-label": t(h, "requestBuilder.show"), ...sx(styles.tabs) }).children(
							h.button.attrs({ type: "button", "aria-pressed": model.responseTab === "body" ? "true" : "false", ...sx(styles.tab) }).on("click", RequestBuilderMessage.PickedResponseTab({ tab: "body" })).children(t(h, "requestBuilder.body")),
							h.button.attrs({ type: "button", "aria-pressed": model.responseTab === "headers" ? "true" : "false", ...sx(styles.tab) }).on("click", RequestBuilderMessage.PickedResponseTab({ tab: "headers" })).children(t(h, "requestBuilder.headers"), h.span.attrs(sx(styles.tabCount)).children(formatNumber(response.headers.length, localeOf(h, props.locale)))),
						),
						model.responseTab === "body"
							? h.pre.attrs({ tabindex: "0", "aria-label": t(h, "requestBuilder.responseBody"), ...sx(styles.pre) }).children(response.body === "" ? "(empty)" : pretty(response.body))
							: h.dl.attrs(sx(styles.headerList)).children(...responseHeaders),
					),
			),
		)
	},
})
