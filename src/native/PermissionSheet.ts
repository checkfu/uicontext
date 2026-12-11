import type * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { permissionSheetLabels } from "../locale/en/permissionSheet.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { alpha, themed, themeOf } from "./Theme.ts"

// Permission Sheet on a phone: what an agent may do in each of your apps, and the moment it asks.
// The browser's two parts with its options:
//
// - `PermissionList`: every app with what the agent may do there and one choice under it: Always
//   allow, Ask first or Never. Put it in a Sheet.
// - `PermissionRequest`: "Work wants to use:" in the conversation, each app with its scope and a
//   warning when it reaches far; Deny or Allow for this session, then a one-line receipt.
//
//   PermissionList(h, { apps, onChange: (app, access) => Msg.PickedAccess({ app, access }) })
//   PermissionRequest(h, { agent: "Work", apps, state: "pending", onAllow: Msg.Allowed({ id }), onDeny: Msg.Denied({ id }) })

const { t } = labels(permissionSheetLabels)

export type AppAccess = "always" | "ask" | "never"
export const appAccessLabel: Record<AppAccess, string> = { always: "Always allow", ask: "Ask first", never: "Never" }

/** An app's mark: its letter on its color. */
export interface AppMarkData {
	readonly letter: string
	readonly tone: "gray" | "red" | "orange" | "yellow" | "green" | "blue" | "indigo" | "purple"
}

export interface AppPermission {
	readonly id: string
	readonly name: string
	readonly mark: AppMarkData
	/** what the agent does there, in a few words: "Read and send email" */
	readonly description?: string | undefined
	readonly access: AppAccess
	/** the app isn't connected: the row shows it and can't change */
	readonly disconnected?: boolean | undefined
}

export interface RequestedApp {
	readonly id: string
	readonly name: string
	readonly mark: AppMarkData
	/** "full": it can act; "view": it can only look */
	readonly scope: "full" | "view"
	/** a reach worth saying out loud: "Can send email as you" */
	readonly warning?: string | undefined
}

const styles = themed((t) => ({
	list: { minWidth: 0 },
	row: { gap: t.space.md, paddingVertical: t.space.lg, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	last: { borderBottomWidth: 0 },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	mark: { alignItems: "center", justifyContent: "center", borderRadius: t.corner.control, borderCurve: "continuous" },
	letter: { color: t.color.panel, fontWeight: t.weight.bold },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	description: { ...t.type.meta, color: t.color.muted },
	off: { ...t.type.meta, color: t.color.faint },
	request: { gap: t.space.lg, padding: t.space.lg, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	requestTitle: { ...t.type.cardTitle, color: t.color.fg },
	apps: { borderRadius: t.corner.control, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, overflow: "hidden" },
	app: { gap: t.space.xs, paddingVertical: t.space.md, paddingHorizontal: t.space.lg, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	firstApp: { borderTopWidth: 0 },
	appName: { ...t.type.body, color: t.color.fg, flex: 1, minWidth: 0 },
	scope: { ...t.type.meta, fontSize: t.font.xs, fontWeight: t.weight.medium, paddingHorizontal: t.space.md, paddingVertical: t.space.xxs, borderRadius: t.corner.pill, overflow: "hidden" },
	warning: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingStart: 30 },
	warningText: { ...t.type.meta, color: t.color.danger, flex: 1 },
	note: { ...t.type.meta, color: t.color.muted },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	answer: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingVertical: t.space.md, paddingHorizontal: t.space.lg, borderRadius: t.corner.card, borderCurve: "continuous", backgroundColor: t.color.raised },
	answerText: { ...t.type.meta, color: t.color.muted, flex: 1 },
} as const))

/** An app's mark: its letter on its color, `size` points square. */
export const AppMark = <M>(h: Native.H<M>, mark: AppMarkData, size = 28) => {
	const theme = themeOf(h)
	const s = styles(theme)
	return h.view
		.style({ ...s.mark, width: size, height: size, backgroundColor: theme.choice[mark.tone] })
		.prop("accessible", false)
		.prop("importantForAccessibility", "no-hide-descendants")
		.children(h.text.style({ ...s.letter, fontSize: Math.round(size * 0.46) }).children(mark.letter))
}

const choices = (["always", "ask", "never"] as const).map((value) => ({ value, label: appAccessLabel[value] }))

export interface PermissionListOptions<M> {
	readonly apps: ReadonlyArray<AppPermission>
	readonly onChange: (app: string, access: AppAccess) => M
	readonly label?: string | undefined
}

/** Every app with what the agent may do in it: Always allow, Ask first or Never. */
export const PermissionList = <M>(h: Native.H<M>, options: PermissionListOptions<M>) => {
	const s = styles(themeOf(h))
	const last = options.apps.length - 1
	return h.view.style(s.list).prop("accessibilityLabel", options.label ?? t(h, "permissionSheet.appPermissions")).children(
		options.apps.map((app, i) => h.view.key(app.id).style(i === last ? { ...s.row, ...s.last } : s.row).prop("testID", `permission-${app.id}`).children(
			h.view.style(s.head).children(
				AppMark(h, app.mark),
				h.view.style(s.text).children(
					h.text.style(s.name).children(app.name),
					app.description === undefined ? null : h.text.style(s.description).children(app.description),
				),
				app.disconnected === true ? h.text.style(s.off).children(t(h, "permissionSheet.notConnected")) : null,
			),
			app.disconnected === true ? null : SegmentedControl(h, {
				key: app.id, label: t(h, "permissionSheet.nameWhatTheAgent", { name: app.name }), value: app.access, size: "sm", fullWidth: true,
				options: choices, onChange: (value) => options.onChange(app.id, value === "always" || value === "never" ? value : "ask"),
				testID: `permission-${app.id}-access`,
			}),
		)),
	)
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
	readonly testID?: string | undefined
}

const names = (apps: ReadonlyArray<RequestedApp>) =>
	new Intl.ListFormat("en-US", { style: "long", type: "conjunction" }).format(apps.map((a) => a.name))

/** An agent asking to use apps, with Deny and Allow for this session; once answered, a receipt. */
export const PermissionRequest = <M>(h: Native.H<M>, options: PermissionRequestOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const listed = names(options.apps)
	if (options.state !== "pending") {
		const allowed = options.state === "allowed"
		const text = t(h, allowed ? "permissionSheet.allowedApps" : "permissionSheet.deniedApps", { apps: listed })
		return h.view.style(s.answer).prop("testID", options.testID).prop("accessible", true).prop("accessibilityLabel", text).children(
			Icon(h, allowed ? "check" : "close", { size: 14, color: allowed ? theme.color.success : theme.color.danger }),
			h.text.style(s.answerText).children(text),
		)
	}
	const answering = options.answering === true
	return h.view.style(s.request).prop("testID", options.testID).children(
		h.text.style(s.requestTitle).prop("role", "heading").prop("accessibilityLabel", t(h, "permissionSheet.agentWantsToUse", { agent: options.agent, names: listed }))
			.children(t(h, "permissionSheet.agentWantsToUse2", { agent: options.agent })),
		h.view.style(s.apps).prop("accessibilityLabel", t(h, "permissionSheet.apps")).children(options.apps.map((app, i) => {
			const view = app.scope === "view"
			return h.view.key(app.id).style(i === 0 ? { ...s.app, ...s.firstApp } : s.app).children(
				h.view.style(s.head).children(
					AppMark(h, app.mark, 20),
					h.text.style(s.appName).prop("numberOfLines", 1).children(app.name),
					h.text.style({ ...s.scope, color: view ? theme.choice.blue : theme.color.fg, backgroundColor: view ? alpha(theme.choice.blue, 0.12) : theme.color.selected })
						.children(view ? t(h, "permissionSheet.viewOnly") : t(h, "permissionSheet.fullControl")),
				),
				app.warning === undefined ? null : h.view.style(s.warning).children(
					Icon(h, "alert", { size: 14, color: theme.color.danger }),
					h.text.style(s.warningText).children(app.warning),
				),
			)
		})),
		options.note === undefined ? null : h.text.style(s.note).children(options.note),
		h.view.style(s.actions).children(
			Button(h, { label: t(h, "permissionSheet.deny"), emphasis: "outline", disabled: answering, onPress: options.onDeny, ...(options.testID === undefined ? {} : { testID: `${options.testID}-deny` }) }),
			Button(h, { label: t(h, "permissionSheet.allowForThisSession"), tone: "primary", busy: answering, onPress: options.onAllow, ...(options.testID === undefined ? {} : { testID: `${options.testID}-allow` }) }),
		),
	)
}
