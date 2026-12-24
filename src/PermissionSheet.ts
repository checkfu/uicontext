import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { buttonStyle } from "./Button.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { type Style, sx } from "./Sx.ts"
import { choice, color, corner, elevation, font, leading, space, stroke, weight } from "./tokens.stylex.ts"
import { AppMark, type WorkConnector } from "./WorkRail.ts"
import { labels, localeSource } from "./Locale.ts"
import { permissionSheetLabels } from "./locale/en/permissionSheet.ts"

const { t, tParts } = labels(permissionSheetLabels)

// Permission Sheet: what an agent may do in each of your apps, and the moment it asks.
//
// - `PermissionList`: every app with what the agent may do there ("Read and send email") and one
//   choice: Always allow, Ask first, or Never. Put it in a Sheet: the app's settings for its agent.
// - `PermissionRequest`: "Work wants to use:" in the conversation, when a task reaches an app set to
//   Ask first. Each app shows its scope (Full control, View only) and a warning when it reaches far
//   ("Can send email as you"); Deny or Allow for this session. Once answered it reads as a receipt.
//
// The choices are the caller's: `onChange`, `onAllow` and `onDeny` ask, and the app keeps the answer.
//
//   PermissionList(h, { apps, onChange: (app, access) => Msg.PickedAccess({ app, access }) })
//   PermissionRequest(h, { agent: "Work", apps, state: "pending", onAllow: Msg.Allowed({ id }), onDeny: Msg.Denied({ id }) })

export type AppAccess = "always" | "ask" | "never"
export const appAccessLabel: Record<AppAccess, string> = { always: "Always allow", ask: "Ask first", never: "Never" }

export interface AppPermission {
	readonly id: string
	readonly name: string
	readonly mark: WorkConnector["mark"]
	/** what the agent does there, in a few words: "Read and send email" */
	readonly description?: string | undefined
	readonly access: AppAccess
	/** the app isn't connected: the row shows it and can't change */
	readonly disconnected?: boolean | undefined
}

const styles = stylex.create({
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	row: {
		display: "flex", alignItems: "center", gap: space.lg, flexWrap: { default: "nowrap", "@container (max-width: 460px)": "wrap" }, minWidth: 0,
		paddingBlock: space.lg, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	mark: { width: 28, height: 28, fontSize: font.sm, borderRadius: corner.control },
	text: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, flexBasis: "12rem", minWidth: 0 },
	name: { fontSize: font.base, fontWeight: weight.medium, color: color.fg },
	description: { color: color.muted, fontSize: font.sm, lineHeight: leading.label },
	off: { color: color.faint, fontSize: font.sm },
	control: { flexShrink: 0, width: { default: "17.5rem", "@container (max-width: 460px)": "100%" } },
	wrap: { containerType: "inline-size", inlineSize: "100%" },
	// request
	request: {
		display: "flex", flexDirection: "column", gap: space.lg, boxSizing: "border-box", width: "min(100%, 32rem)", padding: space.xl,
		borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, boxShadow: elevation.raised,
	},
	settled: { gap: space.sm, paddingBlock: space.md, paddingInline: space.lg, boxShadow: "none", backgroundColor: color.raised },
	head: { display: "flex", alignItems: "center", gap: space.md, margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	headIcon: { display: "grid", color: color.muted },
	apps: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", borderRadius: corner.control, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, overflow: "clip" },
	app: { display: "flex", flexDirection: "column", gap: space.xs, paddingBlock: space.md, paddingInline: space.lg,
		borderTopWidth: { default: 1, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line },
	appLine: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	appName: { flexGrow: 1, minWidth: 0, fontSize: font.base, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	scope: { flexShrink: 0, height: 22, display: "inline-flex", alignItems: "center", paddingInline: space.md, borderRadius: corner.pill,
		fontSize: font.xs, fontWeight: weight.medium, backgroundColor: color.selected, color: color.fg, whiteSpace: "nowrap" },
	view: { backgroundColor: `color-mix(in srgb, ${choice.blue} 12%, transparent)`, color: choice.blue },
	warning: { display: "flex", alignItems: "center", gap: space.sm, paddingInlineStart: 30, color: color.danger, fontSize: font.sm },
	note: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	actions: { display: "flex", gap: space.sm, flexWrap: "wrap" },
	answer: { display: "flex", alignItems: "center", gap: space.sm, margin: 0, color: color.muted, fontSize: font.sm },
	answerApps: { color: color.fg, fontWeight: weight.medium },
	allowed: { color: color.success },
	denied: { color: color.danger },
})

const Svg = <M>(h: Html.H<M>, d: string, size = 16) =>
	h.svg.attrs({ width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8",
		"stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }).children(h.path.attr("d", d))

const choices = (["always", "ask", "never"] as const).map((value) => ({ value, label: appAccessLabel[value] }))

/** Every app with what the agent may do in it: Always allow, Ask first or Never. */
export const PermissionList = <M>(h: Html.H<M>, options: {
	readonly apps: ReadonlyArray<AppPermission>
	readonly onChange: (app: string, access: AppAccess) => M
	readonly label?: string | undefined
	readonly style?: Style | undefined
}) =>
	h.div.attrs(sx(styles.wrap, options.style)).children(
		h.ul.attrs({ "aria-label": options.label ?? t(h, "permissionSheet.appPermissions"), ...sx(styles.list) }).children(options.apps.map((app) => h.li.key(app.id).attrs(sx(styles.row)).children(
			AppMark(h, app.mark, styles.mark),
			h.span.attrs(sx(styles.text)).children(
				h.span.attrs({ id: `permission-${app.id}`, ...sx(styles.name) }).children(app.name),
				app.description !== undefined && h.span.attrs(sx(styles.description)).children(app.description),
			),
			app.disconnected === true
				? h.span.attrs(sx(styles.off)).children(t(h, "permissionSheet.notConnected"))
				: h.div.attrs(sx(styles.control)).children(SegmentedControl(h, {
					key: app.id, label: t(h, "permissionSheet.nameWhatTheAgent", { name: app.name }), value: app.access, size: "sm", fullWidth: true,
					options: choices, onChange: (value) => options.onChange(app.id, value === "always" || value === "never" ? value : "ask"),
				})),
		))),
	)

export interface RequestedApp {
	readonly id: string
	readonly name: string
	readonly mark: WorkConnector["mark"]
	/** "full": it can act; "view": it can only look */
	readonly scope: "full" | "view"
	/** a reach worth saying out loud: "Can send email as you" */
	readonly warning?: string | undefined
}

export interface PermissionRequestOptions<M> {
	/** who asks: the agent's name */
	readonly agent: string
	readonly apps: ReadonlyArray<RequestedApp>
	/** a sentence under the apps: what happens while it works */
	readonly note?: string | undefined
	readonly state: "pending" | "allowed" | "denied"
	readonly onAllow: M
	readonly onDeny: M
	/** the answer is on its way: the buttons wait */
	readonly answering?: boolean | undefined
	readonly style?: Style | undefined
}

const names = (apps: ReadonlyArray<RequestedApp>) =>
	new Intl.ListFormat("en-US", { style: "long", type: "conjunction" }).format(apps.map((a) => a.name))

/** An agent asking to use apps, with Deny and Allow for this session; once answered, a receipt. */
export const PermissionRequest = <M>(h: Html.H<M>, options: PermissionRequestOptions<M>) => {
	if (options.state !== "pending") {
		const allowed = options.state === "allowed"
		return h.div.attrs({ role: "status", ...sx(styles.request, styles.settled, options.style) }).children(
			h.p.attrs(sx(styles.answer)).children(
				h.span.attrs(sx(allowed ? styles.allowed : styles.denied)).children(Svg(h, allowed ? "m5 12 5 5L20 7" : "M6 6l12 12M18 6 6 18", 14)),
				...tParts(h, allowed ? "permissionSheet.allowedApps" : "permissionSheet.deniedApps", { apps: h.span.attrs(sx(styles.answerApps)).children(names(options.apps)) }),
			),
		)
	}
	return h.section.attrs({ "aria-label": t(h, "permissionSheet.agentWantsToUse", { agent: options.agent, names: names(options.apps) }), ...sx(styles.request, options.style) }).children(
		h.p.attrs(sx(styles.head)).children(h.span.attrs(sx(styles.headIcon)).children(Svg(h, "M4 4l6.5 16 2.3-6.7L19.5 11 4 4Z", 18)), t(h, "permissionSheet.agentWantsToUse2", { agent: options.agent })),
		h.ul.attrs({ "aria-label": t(h, "permissionSheet.apps"), ...sx(styles.apps) }).children(options.apps.map((app) => h.li.key(app.id).attrs(sx(styles.app)).children(
			h.span.attrs(sx(styles.appLine)).children(
				AppMark(h, app.mark),
				h.span.attrs(sx(styles.appName)).children(app.name),
				h.span.attrs(sx(styles.scope, app.scope === "view" && styles.view)).children(app.scope === "full" ? t(h, "permissionSheet.fullControl") : t(h, "permissionSheet.viewOnly")),
			),
			app.warning !== undefined && h.span.attrs(sx(styles.warning)).children(Svg(h, "M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z", 14), app.warning),
		))),
		options.note !== undefined && h.p.attrs(sx(styles.note)).children(options.note),
		h.div.attrs(sx(styles.actions)).children(
			h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "md", emphasis: "outline" })) }).disabled(options.answering === true).on("click", options.onDeny).children(t(h, "permissionSheet.deny")),
			h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "md", tone: "primary" })) }).disabled(options.answering === true).on("click", options.onAllow).children(t(h, "permissionSheet.allowForThisSession")),
		),
	)
}
