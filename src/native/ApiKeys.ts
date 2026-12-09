import { Alert } from "@effect/ui-native/kit/Alert"
import { Share } from "@effect/ui-native/kit/Share"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Redacted, Result, Schema } from "effect"
import { accessLabel, accessOptions, ApiKeysEvents, ApiKeysLogic, ApiKeysMessage, apiKeysCopy, asks, expiryOptions, isPending, nameProblem } from "../blocks/saas/ApiKeys.core.ts"
import { Badge } from "./Badge.ts"
import { Button } from "./Button.ts"
import { Chip, ChipList } from "./Chip.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { RowSeparator } from "./Separator.ts"
import { SettingsSection } from "./Settings.ts"
import { Sheet } from "./Sheet.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

export { ApiKeysEvents, ApiKeysProps } from "../blocks/saas/ApiKeys.core.ts"

// API keys on a phone: a section of rows, each key's name, the start of the key and when it was made
// and used, with Revoke, which asks first in the system's own alert. New opens a sheet for the name
// (and access and expiry, when the app asks them); the new key then shows once in the same sheet,
// with the system's share sheet to send it to a password manager. The rules are the browser's
// (../blocks/saas/ApiKeys.core.ts).
//
//   ApiKeys(h, { key: "keys", props: { keys, created, outcome }, onEmit: { RequestedCreate: ..., RequestedRevoke: ..., RequestedForgetCreated: ... } })

// a host adds only what it alone does: the share sheet, and the alert that confirms a revoke
const NativeMessage = UiSchema.TaggedEnum({ PressedShare: {}, AnsweredRevoke: { revoke: Schema.Boolean } })

const styles = themed((t) => ({
	row: { gap: t.space.xs, padding: t.space.md },
	line: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	name: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0 },
	mono: { ...t.type.code, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.faint },
	expired: { color: t.color.danger },
	error: { ...t.type.body, color: t.color.danger },
	empty: { gap: t.space.xs, padding: t.space.md },
	emptyTitle: { ...t.type.body, color: t.color.fg },
	emptyHint: { ...t.type.meta, color: t.color.muted },
	usage: { ...t.type.code, color: t.color.fg, padding: t.space.md, marginBottom: t.space.sm, borderRadius: t.corner.control, borderCurve: "continuous", backgroundColor: t.color.hover },
	form: { gap: t.space.lg },
	group: { gap: t.space.xs },
	label: { ...t.type.control, color: t.color.fg },
	secret: { ...t.type.code, color: t.color.fg, padding: t.space.lg, borderRadius: t.corner.control, borderCurve: "continuous", backgroundColor: t.color.hover },
	note: { ...t.type.body, color: t.color.muted },
} as const))

export const ApiKeys = Native.component(ApiKeysLogic, { message: NativeMessage }).make({
	update: {
		// after the core marked the key: the system's alert asks, and its answer revokes or keeps it
		ClickedRevoke: ($) => {
			const key = $.props.keys.find((k) => k.id === $.model.revoking)
			const noun = apiKeysCopy($.props.copy).noun
			return key === undefined ? $.model : $.run(
				Alert.make({
					title: `Revoke ${key.name}?`,
					message: `Anything using this ${noun} stops working at once.`,
					buttons: [{ id: "keep", text: "Keep", style: "cancel" }, { id: "revoke", text: "Revoke", style: "destructive" }],
				}).pipe(Command.map((pressed) => NativeMessage.AnsweredRevoke({ revoke: Result.getOrUndefined(pressed) === "revoke" }))),
			)
		},
		AnsweredRevoke: ($, { revoke }) => ($.model.revoking === null ? $.model : revoke ? $.evolve({ revoking: null }).emit(ApiKeysEvents.RequestedRevoke({ id: $.model.revoking })) : $.evolve({ revoking: null })),
		PressedShare: ($) => ($.props.created == null ? $.model : $.run(Share.make({ message: Redacted.value($.props.created.value) }).pipe(Command.asNoop))),
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const words = apiKeysCopy(props.copy)
		const showAccess = asks(props, "access")
		const created = props.created ?? null
		const refusal = (request: string) => (props.outcome?._tag === "Refused" && props.outcome.request === request ? props.outcome.reason : null)
		const problem = nameProblem(model, words.noun)
		return h.view.children(
			SettingsSection(h, {
				title: words.title,
				description: words.lead,
				aside: Button(h, { label: "New", size: "sm", tone: "primary", onPress: ApiKeysMessage.ClickedCreate(), testID: "api-keys-new" }),
				card: "flush",
				children: h.view.children(
					props.usage !== undefined && h.text.style(s.usage).prop("selectable", true).children(props.usage),
					props.keys.length === 0
						? h.view.style(s.empty).children(h.text.style(s.emptyTitle).children(words.empty), h.text.style(s.emptyHint).children(words.emptyHint))
						: h.view.children(...props.keys.map((k, i) => {
							const request = `revoke:${k.id}`
							const error = refusal(request)
							return h.view.key(k.id).style(s.row).children(
								h.view.style(s.line).children(
									h.text.style(s.name).prop("numberOfLines", 1).children(k.name),
									showAccess && Badge(h, { label: accessLabel[k.access], size: "sm", tone: k.access === "admin" ? "warning" : "neutral" }),
								),
								h.text.style(s.mono).prop("accessibilityLabel", `Starts with ${k.prefix}`).children(`${k.prefix}…`),
								h.text.style(s.meta).children(
									[k.created, k.lastUsed].join(" · "),
									k.expires !== undefined && h.text.style(k.expired === true ? s.expired : {}).children(` · ${k.expires}`),
								),
								h.view.style(s.line).children(
									Button(h, { label: "Revoke", size: "sm", emphasis: "ghost", tone: "danger", busy: isPending(props.outcome, request), busyLabel: "Revoking…", onPress: ApiKeysMessage.ClickedRevoke({ id: k.id }), testID: `revoke-${k.id}` }).prop("accessibilityLabel", `Revoke ${k.name}`),
								),
								error !== null && h.text.style(s.error).prop("role", "alert").children(error),
								i < props.keys.length - 1 && RowSeparator(h, { inset: theme.space.md }),
							)
						})),
				),
			}),
			Sheet(h, {
				key: "api-key-create",
				open: model.creating,
				title: created === null ? words.createTitle : `${created.name} is ready`,
				...(created === null ? {} : { description: `Copy it now. For your safety, it won't be shown again.` }),
				onOpenChange: (open) => (open ? undefined : created === null ? ApiKeysMessage.ClosedCreate() : ApiKeysMessage.ClickedDoneShownOnce()),
				children: !model.creating
					? []
					: created !== null
						? [h.view.style(s.form).children(
							h.text.style(s.secret).prop("selectable", true).prop("accessibilityLabel", words.secret).prop("testID", "api-key-value").children(Redacted.value(created.value)),
							h.text.style(s.note).children("Share sends it to your password manager."),
						)]
						: [h.view.style(s.form).children(
							TextField(h, {
								key: "name", label: "Name", value: model.name, placeholder: words.namePlaceholder,
								...(problem === undefined ? {} : { error: problem }),
								onChange: (name) => ApiKeysMessage.UpdatedName({ name }),
								testID: "api-key-name",
							}),
							showAccess && h.view.key("access").style(s.group).children(
								h.text.style(s.label).children("Access"),
								SegmentedControl(h, { value: model.access, label: "Access", fullWidth: true, options: accessOptions.map(({ value, label }) => ({ value, label })), onChange: (access) => ApiKeysMessage.PickedAccess({ access }) }),
							),
							asks(props, "expires") && h.view.key("expires").style(s.group).children(
								h.text.style(s.label).children("Expires after"),
								ChipList(h, { label: "Expires after" }, expiryOptions.map((o) =>
									Chip(h, { label: o.label, selected: model.expires === o.value, onPress: ApiKeysMessage.PickedExpiry({ expires: o.value }) }).key(o.value))),
							),
							refusal("create") !== null && h.text.style(s.error).prop("role", "alert").children(refusal("create")),
						)],
				footer: !model.creating
					? []
					: created !== null
						? [
							Button(h, { label: "Done", emphasis: "ghost", onPress: ApiKeysMessage.ClickedDoneShownOnce(), testID: "api-key-done" }),
							Button(h, { label: "Share", tone: "primary", onPress: NativeMessage.PressedShare(), testID: "api-key-share" }),
						]
						: [Button(h, { label: words.create, tone: "primary", busy: isPending(props.outcome, "create"), busyLabel: "Creating…", onPress: ApiKeysMessage.SubmittedCreate(), testID: "api-key-create" })],
			}),
		)
	},
})
