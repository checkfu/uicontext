import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import {
	AccessRequestEvents,
	AccessRequestLogic,
	AccessRequestMessage,
	AccessRequestProps,
	canRequest,
	NOTE_MAX,
	pickedRole,
	roleLabelOf,
} from "./AccessRequest.core.ts"
import { FrameIcon } from "./AppFrame.ts"
import { Button, ButtonLabel } from "./Button.ts"
import { Textarea } from "./FormControls.ts"
import { labels } from "./Locale.ts"
import { accessRequestLabels } from "./locale/en/accessRequest.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { liveRegion, sx } from "./Sx.ts"
import { color, font, space, weight } from "./tokens.stylex.ts"

const { t } = labels(accessRequestLabels)

// Access Request: what stands in for a page, a file or a record someone can't open. It says so
// without saying why (a link to something private reads the same as a mistyped one), then offers
// the access to ask for, a note, and Request access. Asked, it says the request waits; declined, it
// says so and offers to ask again. The app puts its own way out (Go home) beside it.
//
//   AccessRequest(h, { key: page, props: { roles, status: request.status, asked: request.role, pending },
//     onEmit: { RequestedAccess: ({ role, note }) => Msg.AskedForAccess({ role, note }) } })

export { AccessRequestEvents, AccessRequestMessage, AccessRequestProps }

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", alignItems: "center", gap: space.lg, inlineSize: "min(100%, 26rem)", marginInline: "auto", textAlign: "center" },
	mark: { display: "grid", placeItems: "center", inlineSize: 40, blockSize: 40, borderRadius: "50%", backgroundColor: color.raised, color: color.muted },
	text: { display: "flex", flexDirection: "column", gap: space.xs },
	title: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, color: color.fg, textWrap: "balance" },
	hint: { margin: 0, fontSize: font.sm, color: color.muted, textWrap: "pretty" },
	form: { display: "flex", flexDirection: "column", alignItems: "stretch", gap: space.md, inlineSize: "100%", textAlign: "start" },
	note: { resize: "vertical", minBlockSize: 64 },
	refusal: { margin: 0, fontSize: font.sm, color: color.danger },
})

export const AccessRequest = /* @__PURE__ */ Html.component(AccessRequestLogic).make({
	view: (h, model) => {
		const props = h.props
		const asked = props.status === "asked"
		const role = pickedRole(props, model)
		const title = asked ? t(h, "accessRequest.asked") : props.status === "declined" ? t(h, "accessRequest.declined") : (props.title ?? t(h, "accessRequest.title"))
		const hint = asked
			? t(h, "accessRequest.askedHint", { role: roleLabelOf(props, props.asked ?? role ?? "") })
			: props.status === "declined" ? t(h, "accessRequest.declinedHint") : t(h, "accessRequest.hint")
		return h.section.attrs({ "aria-label": title, ...sx(styles.root) }).children(
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children(FrameIcon(h, asked ? "clock" : "key", 18)),
			h.div.attrs(sx(styles.text)).children(
				h.h2.attrs(sx(styles.title)).children(title),
				h.p.attrs({ role: "status", ...sx(styles.hint) }).children(hint),
			),
			!asked && h.form.attrs({ "aria-label": t(h, "accessRequest.request"), ...sx(styles.form) })
				.on("submit", AccessRequestMessage.PressedRequest(), { preventDefault: true })
				.children(
					props.roles.length > 1 && SegmentedControl(h, {
						key: "role", label: t(h, "accessRequest.role"), value: role, fullWidth: true, size: "sm",
						options: props.roles.map((r) => ({ value: r.value, label: r.label })),
						onChange: (value) => AccessRequestMessage.PickedRole({ role: value }),
					}),
					Textarea(h, { size: "sm", style: styles.note })
						.attrs({ "aria-label": t(h, "accessRequest.note"), placeholder: t(h, "accessRequest.notePlaceholder"), rows: "2", maxlength: String(NOTE_MAX) })
						.value(model.note)
						.on("input", ({ value }) => AccessRequestMessage.EditedNote({ text: value })),
					Button(h, { tone: "primary" })
						.attrs({ type: "submit", "aria-disabled": canRequest(props) ? undefined : "true" })
						.children(ButtonLabel(h, props.pending === true, t(h, "accessRequest.request"), t(h, "accessRequest.requesting"))),
				),
			h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.refusal) }).children(props.refusal ?? null),
		)
	},
})
