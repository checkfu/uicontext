import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { recordLinksLabels } from "../locale/en/recordLinks.ts"
import { inFlight, RecordLinksLogic, RecordLinksMessage, refusal, shownLinks, siteOf, titleOf } from "../RecordLinks.core.ts"
import { Button } from "./Button.ts"
import { iconPaths, PathIcon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

const { t } = labels(recordLinksLabels)

// Links on a record on a phone: the same rules as the browser's (../RecordLinks.core.ts). Each link
// is a row a thumb can hit, with its title and site; a tap asks the app to open it. Remove sits at
// the row's end. Add link opens a sheet with the address and an optional title.

const styles = themed((t) => ({
	section: { gap: t.space.xs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.row },
	pressable: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingVertical: t.space.sm },
	pressed: { opacity: t.state.pressed },
	pending: { opacity: 0.55 },
	text: { flex: 1, minWidth: 0 },
	title: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	site: { ...t.type.meta, color: t.color.faint },
	empty: { ...t.type.body, color: t.color.faint },
	alert: { ...t.type.meta, color: t.color.danger },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	form: { gap: t.space.md },
} as const))

export const RecordLinks = Native.component(RecordLinksLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const links = shownLinks(props, model)
		const busy = inFlight(props, model) !== null
		const refused = refusal(props, model)
		return h.view.style(s.section).prop("testID", `record-links-${props.id}`).children(
			links.length === 0
				? h.text.style(s.empty).children(t(h, "recordLinks.none"))
				: h.view.prop("accessibilityLabel", t(h, "recordLinks.links")).children(
					...links.map((link) =>
						h.view.key(link.id).style({ ...s.row, ...(link.pending === true ? s.pending : {}) }).children(
							Pressable(h, { onPress: RecordLinksMessage.PressedLink({ url: link.url }), props: { ...pressFeedback(s.pressed) } })
								.style(s.pressable)
								.prop("role", "link")
								.prop("accessibilityLabel", `${titleOf(link)}, ${siteOf(link.url)}`)
								.children(
									PathIcon(h, iconPaths.globe, { size: 16, color: theme.color.faint }),
									h.view.style(s.text).children(
										h.text.style(s.title).prop("numberOfLines", 1).children(titleOf(link)),
										h.text.style(s.site).prop("numberOfLines", 1).children(siteOf(link.url)),
									),
								),
							props.can.includes("detach") && link.pending !== true &&
								Button(h, {
									label: t(h, "recordLinks.removeTitle", { title: titleOf(link) }),
									iconOnly: true,
									emphasis: "ghost",
									size: "sm",
									disabled: busy,
									icon: PathIcon(h, iconPaths.close, { size: 14, color: theme.color.muted }),
									onPress: RecordLinksMessage.ClickedRemove({ link: link.id }),
								}),
						)),
				),
			refused !== null && h.text.style(s.alert).prop("role", "alert").children(refused),
			h.view.style(s.actions).children(
				refused !== null && model.sent?._tag === "Attach" &&
					Button(h, { label: t(h, "recordLinks.editAgain"), size: "sm", emphasis: "ghost", onPress: RecordLinksMessage.ClickedEditAgain() }),
				props.can.includes("attach") &&
					Button(h, { label: t(h, "recordLinks.add"), size: "sm", emphasis: "outline", disabled: busy, onPress: RecordLinksMessage.ClickedAdd() }),
			),
			props.can.includes("attach") && Sheet(h, {
				key: `add-${props.id}`,
				open: model.adding,
				title: t(h, "recordLinks.add"),
				onOpenChange: (open) => (open ? undefined : RecordLinksMessage.ClickedCancel()),
				children: h.view.style(s.form).children(
					TextField(h, {
						label: t(h, "recordLinks.address"),
						value: model.url,
						onChange: (url) => RecordLinksMessage.ChangedUrl({ url }),
						placeholder: "https://",
						keyboard: "url",
						autoCapitalize: "none",
						returnKey: "next",
						testID: `record-links-${props.id}-url`,
						...(model.invalid ? { error: t(h, "recordLinks.notAnAddress") } : {}),
					}),
					TextField(h, {
						label: t(h, "recordLinks.title"),
						value: model.title,
						onChange: (title) => RecordLinksMessage.ChangedTitle({ title }),
						onSubmit: RecordLinksMessage.SubmittedLink(),
						optional: true,
						returnKey: "done",
						testID: `record-links-${props.id}-title`,
					}),
					Button(h, { label: t(h, "recordLinks.attach"), tone: "primary", emphasis: "solid", disabled: busy, onPress: RecordLinksMessage.SubmittedLink() }),
				),
			}),
		)
	},
})
