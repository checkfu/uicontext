import { Alert } from "@effect/ui-native/kit/Alert"
import { Share } from "@effect/ui-native/kit/Share"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Redacted, Result, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatCount, formatMoney } from "../../../../domain/Format.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { ApiAccess, type Invoice } from "../../../../domain/Saas.ts"
import { only } from "../../../../Emit.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip, ChipList } from "../../../../native/Chip.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Members } from "../../../../native/Members.ts"
import { Meter } from "../../../../native/Meter.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { SettingsBody, SettingsSection } from "../../../../native/Settings.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { me } from "../../domain/Analytics.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { AnalyticsRoute } from "../../routes.ts"
import { ChangeWorkspace, WorkspaceChange } from "../../writes.ts"

// Workspace settings on a phone: the team, API keys and billing, one tab at a time as in the
// browser. A new key shows once, in its sheet, with the system's share sheet to send it where it's
// needed. Revoking a key and cancelling the plan ask first, in the system's own alert.

const tabs = [
	{ value: "team", label: "Team" },
	{ value: "keys", label: "API keys" },
	{ value: "billing", label: "Billing" },
] as const
type Tab = (typeof tabs)[number]["value"]
const tabOf = (tab: string | null): Tab => tabs.find((t) => t.value === tab)?.value ?? "team"

const accessOptions = [
	{ value: "read", label: "Read" },
	{ value: "write", label: "Write" },
	{ value: "admin", label: "Admin" },
] as const
const expiryOptions = [
	{ value: "30", label: "30 days" },
	{ value: "90", label: "90 days" },
	{ value: "365", label: "1 year" },
	{ value: "never", label: "Never" },
] as const
const roles = [
	{ value: "owner", label: "Owner", description: "Everything, including billing." },
	{ value: "admin", label: "Admin", description: "Manage members, keys and settings." },
	{ value: "member", label: "Member", description: "Build reports and dashboards." },
	{ value: "viewer", label: "Viewer", description: "Read reports. Doesn’t take a seat." },
]

const KeyDraft = Schema.Struct({ name: Schema.String, access: ApiAccess, expires: Schema.String, tried: Schema.Boolean })

const SettingsMessage = UiSchema.TaggedEnum({
	PickedTab: { tab: Schema.String },
	Requested: { request: Schema.String, change: WorkspaceChange },
	Settled: { request: Schema.String, secret: Schema.NullOr(Schema.Redacted(Schema.String)) },
	Refused: { request: Schema.String, reason: Schema.String },
	OpenedNewKey: {},
	ClosedNewKey: {},
	EditedKey: { draft: KeyDraft },
	PressedCreateKey: {},
	PressedShareKey: {},
	PressedRevokeKey: { id: Schema.String, name: Schema.String },
	PressedCancelPlan: { ends: Schema.String },
	Answered: { request: Schema.String, change: Schema.NullOr(WorkspaceChange) },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	loading: { gap: t.space.md },
	row: { gap: t.space.xs, padding: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	first: { borderTopWidth: 0 },
	line: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	name: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0 },
	mono: { ...t.type.code, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.faint },
	expired: { color: t.color.danger },
	error: { ...t.type.body, color: t.color.danger },
	empty: { ...t.type.body, color: t.color.muted, padding: t.space.md },
	form: { gap: t.space.lg },
	group: { gap: t.space.xs },
	label: { ...t.type.control, color: t.color.fg },
	secret: { ...t.type.code, color: t.color.fg, padding: t.space.lg, borderRadius: t.corner.control, borderCurve: "continuous", backgroundColor: t.color.hover },
	note: { ...t.type.body, color: t.color.muted },
	plan: { gap: t.space.md, padding: t.space.md },
	planName: { ...t.type.cardTitle, color: t.color.fg, flex: 1, minWidth: 0 },
	body: { ...t.type.body, color: t.color.muted },
	meters: { gap: t.space.lg, padding: t.space.md },
	amount: { ...t.type.control, color: t.color.fg, fontVariant: ["tabular-nums"] },
} as const))

const invoiceTone = (status: Invoice["status"]) => (status === "paid" ? "success" : status === "failed" ? "danger" : status === "due" ? "warning" : "neutral")

export const SettingsScreen = Native.component({
	name: "AnalyticsSettings",
	props: Schema.Struct({ tab: Schema.NullOr(Schema.String) }),
	model: Schema.Struct({
		outcome: Schema.NullOr(Outcome),
		newKey: Schema.NullOr(KeyDraft),
		/** the key just made, shown once; never kept past its sheet */
		created: Schema.NullOr(Schema.Struct({ name: Schema.String, value: Schema.Redacted(Schema.String) })),
	}),
	message: SettingsMessage,
	reads: { theme: themeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: () => ({ outcome: null, newKey: null, created: null }),
	update: {
		PickedTab: ($, { tab }) =>
			$.evolve({ outcome: null }).run(Router.replace(AnalyticsRoute, tab === "team" ? AnalyticsRoute.Settings() : AnalyticsRoute.SettingsTab({ params: { tab } })).pipe(Command.asNoop)),
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changed(request, change)),
		Settled: ($, { request, secret }) => {
			if (request === "create" && secret !== null) {
				return $.evolve({ outcome: accepted(request), created: { name: $.model.newKey?.name.trim() || "New key", value: secret } })
			}
			const toast = request.startsWith("revoke:") ? "Key revoked" : request === "cancel" ? "Your plan will end" : request === "resume" ? "Your plan renews" : null
			return toast === null
				? $.evolve({ outcome: accepted(request) })
				: $.evolve({ outcome: accepted(request) }).send(ToastProvider, showToast({ id: `settings-${request}`, title: toast, variant: "success" }))
		},
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		OpenedNewKey: ($) => $.evolve({ newKey: { name: "", access: "read", expires: "90", tried: false }, created: null, outcome: null }),
		// the key's value goes with the sheet
		ClosedNewKey: ($) => $.evolve({ newKey: null, created: null }),
		EditedKey: ($, { draft }) => $.evolve({ newKey: draft, outcome: null }),
		PressedCreateKey: ($) => {
			const draft = $.model.newKey
			if (draft === null || isPending($.model.outcome, "create")) return $.model
			if (draft.name.trim() === "") return $.evolve({ newKey: { ...draft, tried: true } })
			return $.evolve({ outcome: pending("create") }).run(changed("create", { _tag: "CreateKey", name: draft.name.trim(), access: draft.access, expires: draft.expires }))
		},
		PressedShareKey: ($) => ($.model.created === null ? $.model : $.run(Share.make({ message: Redacted.value($.model.created.value) }).pipe(Command.asNoop))),
		PressedRevokeKey: ($, { id, name }) =>
			$.run(
				Alert.make({
					title: `Revoke ${name}?`,
					message: "Anything using this key stops working at once.",
					buttons: [{ id: "keep", text: "Keep", style: "cancel" }, { id: "revoke", text: "Revoke", style: "destructive" }],
				}).pipe(Command.map((pressed) => SettingsMessage.Answered({ request: `revoke:${id}`, change: Result.getOrUndefined(pressed) === "revoke" ? { _tag: "RevokeKey", id } : null }))),
			),
		PressedCancelPlan: ($, { ends }) =>
			$.run(
				Alert.make({
					title: "Cancel your plan?",
					message: `You keep everything until ${ends}. Your data stays, and you can come back any time.`,
					buttons: [{ id: "keep", text: "Keep plan", style: "cancel" }, { id: "cancel", text: "Cancel plan", style: "destructive" }],
				}).pipe(Command.map((pressed) => SettingsMessage.Answered({ request: "cancel", change: Result.getOrUndefined(pressed) === "cancel" ? { _tag: "Cancel", cancelled: true } : null }))),
			),
		Answered: ($, { request, change }) => (change === null ? $.model : $.evolve({ outcome: pending(request) }).run(changed(request, change))),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const tab = tabOf(h.props.tab)
		const result = h.queries.workspace
		const header = SegmentedControl(h, { value: tab, label: "Settings", fullWidth: true, options: tabs, onChange: (value) => SettingsMessage.PickedTab({ tab: value }) })
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(SettingsBody(h, {
				title: "Settings",
				titleInBar: true,
				children: [
					header,
					AsyncResult.isFailure(result)
						? EmptyState(h, { title: "Settings didn't load", hint: "Check your connection and try again." })
						: h.view.style(s.loading).children([0, 1, 2].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 48 })))),
				],
			}))
		}
		const w = result.value
		const outcome = model.outcome
		const ask = (request: string, change: WorkspaceChange) => SettingsMessage.Requested({ request, change })
		const refusal = (request: string) => (outcome?._tag === "Refused" && outcome.request === request ? outcome.reason : null)
		const seatsUsed = w.members.filter((m) => m.role !== "viewer").length

		if (tab === "team") {
			const others = w.members.filter((m) => m.id !== me.id).map((m) => m.id)
			return h.view.style(s.screen).children(SettingsBody(h, {
				title: "Settings",
				titleInBar: true,
				children: [
					header,
					SettingsSection(h, {
						title: "Members",
						description: `${seatsUsed} of ${w.plan.seats} seats used. Viewers don't take one.`,
						card: false,
						children: Members(h, {
							key: "members",
							props: {
								people: w.members,
								roles,
								me: me.id,
								editable: others,
								removable: others,
								invitations: w.invitations,
								invite: { roles: ["member", "admin", "viewer"], note: "An invitation link works once, for 7 days.", resend: false },
								invitation: outcome?._tag === "Accepted" && outcome.request === "invite" ? Redacted.make("https://larkspur.example/join/7Qm2-k9Xp") : null,
								...(outcome === null ? {} : { outcome }),
							},
							onEmit: only({
								RequestedInvite: ({ email, role }) => ask("invite", { _tag: "Invite", email, role }),
								RequestedRole: ({ person, role }) => ask(person, { _tag: "Role", person, role }),
								RequestedRemove: ({ person }) => ask(person, { _tag: "Remove", person }),
								RequestedRevoke: ({ invitation }) => ask(invitation, { _tag: "RevokeInvitation", id: invitation }),
							}),
						}),
					}),
				],
			}))
		}

		if (tab === "keys") {
			const draft = model.newKey
			const created = model.created
			return h.view.style(s.screen).children(
				SettingsBody(h, {
					title: "Settings",
					titleInBar: true,
					children: [
						header,
						SettingsSection(h, {
							title: "API keys",
							description: "Keys let your servers send events and read reports.",
							aside: Button(h, { label: "New key", size: "sm", tone: "primary", onPress: SettingsMessage.OpenedNewKey(), testID: "new-key" }),
							card: "flush",
							children: w.keys.length === 0
								? h.text.style(s.empty).children("No keys yet.")
								: h.view.children(w.keys.map((k, i) => {
									const request = `revoke:${k.id}`
									const error = refusal(request)
									return h.view.key(k.id).style({ ...s.row, ...(i === 0 ? s.first : {}) }).children(
										h.view.style(s.line).children(
											h.text.style(s.name).prop("numberOfLines", 1).children(k.name),
											Badge(h, { label: accessOptions.find((a) => a.value === k.access)?.label ?? k.access, size: "sm" }),
										),
										h.text.style(s.mono).children(`${k.prefix}…`),
										h.text.style(s.meta).children(
											[k.created, k.lastUsed].join(" · "),
											k.expires !== undefined && h.text.style(k.expired === true ? s.expired : {}).children(` · ${k.expires}`),
										),
										h.view.style(s.line).children(
											Button(h, { label: "Revoke", size: "sm", emphasis: "ghost", tone: "danger", busy: isPending(outcome, request), onPress: SettingsMessage.PressedRevokeKey({ id: k.id, name: k.name }), testID: `revoke-key-${k.id}` }),
										),
										error !== null && h.text.style(s.error).prop("role", "alert").children(error),
									)
								})),
						}),
					],
				}),
				Sheet(h, {
					key: "new-key",
					open: draft !== null,
					title: created === null ? "New API key" : `${created.name} is ready`,
					...(created === null ? {} : { description: "Copy it now. For your safety, it won't be shown again." }),
					onOpenChange: (open) => (open ? undefined : SettingsMessage.ClosedNewKey()),
					children: draft === null
						? []
						: created !== null
							? [h.view.style(s.form).children(
								h.text.style(s.secret).prop("selectable", true).prop("testID", "new-key-value").children(Redacted.value(created.value)),
								h.text.style(s.note).children("Share sends it to your password manager or a teammate."),
							)]
							: [h.view.style(s.form).children(
								TextField(h, {
									key: "name", label: "Name", value: draft.name, placeholder: "Production server",
									...(draft.tried && draft.name.trim() === "" ? { error: "Name the key, so you know what uses it." } : {}),
									onChange: (name) => SettingsMessage.EditedKey({ draft: { ...draft, name } }),
									testID: "new-key-name",
								}),
								h.view.key("access").style(s.group).children(
									h.text.style(s.label).children("Access"),
									SegmentedControl(h, { value: draft.access, label: "Access", fullWidth: true, options: accessOptions, onChange: (value) => SettingsMessage.EditedKey({ draft: { ...draft, access: Schema.is(ApiAccess)(value) ? value : draft.access } }) }),
								),
								h.view.key("expires").style(s.group).children(
									h.text.style(s.label).children("Expires after"),
									ChipList(h, { label: "Expires after" }, expiryOptions.map((o) =>
										Chip(h, { label: o.label, selected: draft.expires === o.value, onPress: SettingsMessage.EditedKey({ draft: { ...draft, expires: o.value } }) }).key(o.value))),
								),
								refusal("create") !== null && h.text.style(s.error).prop("role", "alert").children(refusal("create")),
							)],
					footer: draft === null
						? []
						: created !== null
							? [
								Button(h, { label: "Done", emphasis: "ghost", onPress: SettingsMessage.ClosedNewKey() }),
								Button(h, { label: "Share", tone: "primary", onPress: SettingsMessage.PressedShareKey(), testID: "share-key" }),
							]
							: [Button(h, { label: "Create key", tone: "primary", busy: isPending(outcome, "create"), busyLabel: "Creating…", onPress: SettingsMessage.PressedCreateKey(), testID: "create-key" })],
				}),
			)
		}

		const plan = w.plan
		const money = (n: number) => formatMoney(n, "USD")
		const ending = plan.cancelsOn !== undefined
		const planError = refusal("cancel") ?? refusal("resume")
		return h.view.style(s.screen).children(SettingsBody(h, {
			title: "Settings",
			titleInBar: true,
			children: [
				header,
				SettingsSection(h, {
					title: "Plan",
					children: h.view.style(s.plan).children(
						h.view.style(s.line).children(
							h.text.style(s.planName).children(plan.name),
							ending ? Badge(h, { label: "Ending", tone: "warning", size: "sm" }) : plan.status === "past_due" ? Badge(h, { label: "Payment failed", tone: "danger", size: "sm" }) : null,
						),
						h.text.style(s.body).children(`${money(plan.amount)} per ${plan.period === "yearly" ? "year" : "month"} · ${formatCount(plan.seats, "seat")}`),
						h.text.style(s.body).children(ending ? `Ends on ${plan.cancelsOn}` : plan.status === "trialing" ? `Trial ends ${plan.renews}` : `Renews on ${plan.renews}`),
						planError !== null && h.text.style(s.error).prop("role", "alert").children(planError),
						h.view.style(s.line).children(
							ending
								? Button(h, { label: "Keep my plan", tone: "primary", size: "sm", busy: isPending(outcome, "resume"), busyLabel: "Keeping…", onPress: SettingsMessage.Requested({ request: "resume", change: { _tag: "Cancel", cancelled: false } }), testID: "keep-plan" })
								: Button(h, { label: "Cancel plan", emphasis: "ghost", tone: "danger", size: "sm", busy: isPending(outcome, "cancel"), busyLabel: "Cancelling…", onPress: SettingsMessage.PressedCancelPlan({ ends: plan.renews }), testID: "cancel-plan" }),
						),
					),
				}),
				SettingsSection(h, {
					title: "Usage",
					description: "What this workspace used against its plan.",
					children: h.view.style(s.meters).children(
						Meter(h, { key: "events", label: "Events this month", value: w.eventsThisMonth, max: 10_000_000, valueText: `${formatCount(w.eventsThisMonth, "event")} of 10,000,000`, advice: "Resets Dec 1" }),
						Meter(h, { key: "seats", label: "Seats", value: seatsUsed, max: plan.seats, valueText: `${seatsUsed} of ${plan.seats}` }),
					),
				}),
				SettingsSection(h, {
					title: "Invoices",
					card: "flush",
					children: w.invoices.length === 0
						? h.text.style(s.empty).children("Invoices show here after each payment.")
						: h.view.children(w.invoices.map((inv, i) =>
							h.view.key(inv.id).style({ ...s.row, ...(i === 0 ? s.first : {}) }).children(
								h.view.style(s.line).children(
									h.text.style(s.name).prop("numberOfLines", 1).children(inv.date),
									h.text.style(s.amount).children(money(inv.amount)),
								),
								h.view.style(s.line).children(
									h.text.style({ ...s.meta, flex: 1 }).prop("numberOfLines", 1).children(`${inv.number} · ${inv.description}`),
									Badge(h, { label: inv.status.charAt(0).toUpperCase() + inv.status.slice(1), tone: invoiceTone(inv.status), size: "sm" }),
								),
							))),
				}),
			],
		}))
	},
})

const isPending = (outcome: Outcome | null, request: string) => outcome?._tag === "Pending" && outcome.request === request

/** A change, answering its request once settled; a new key's value comes back with it. */
const changed = (request: string, change: WorkspaceChange) =>
	ChangeWorkspace.make({ change }).pipe(Command.match({
		onSuccess: (secret) => SettingsMessage.Settled({ request, secret }),
		onFailure: (error) => SettingsMessage.Refused({ request, reason: error.reason }),
	}))
