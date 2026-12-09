import { Image } from "@effect/ui-native/kit/Image"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { actionOf, canAct, canReconnect, canRecord, canReturn, canTake, ComputerViewLogic, ComputerViewMessage, running, stateWords } from "../Computer.core.ts"
import { pendingOf, refusalOf } from "../domain/Outcome.ts"
import { formatTime } from "../domain/Time.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { computerLabels } from "../locale/en/computer.ts"
import type { Tone } from "../variants.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Button } from "./Button.ts"
import { Callout } from "./Callout.ts"
import { ConfirmDialog } from "./Dialog.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { alpha, themed, themeOf } from "./Theme.ts"

export { ComputerViewEvents, ComputerViewProps } from "../Computer.core.ts"

const { t } = labels(computerLabels)

// An agent's computer on a phone: the same rules as the browser's (../Computer.core.ts). The latest
// frame fills the width under the page's address; when the agent asks, a banner says why with Take
// over, and while you drive, Hand back. Taking control from a working agent asks first, as do the
// machine's destructive actions. A recording or an interactive view stays in the browser: a phone
// shows its still and says so.

const styles = themed((t) => ({
	root: { gap: t.space.md },
	head: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: t.space.sm },
	title: { ...t.type.cardTitle, color: t.color.fg, flexShrink: 1 },
	activity: { ...t.type.meta, color: t.color.muted },
	window: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	windowPerson: { borderColor: t.color.fg, borderWidth: 2 },
	windowOffered: { borderColor: t.color.controlLine },
	bar: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.md, paddingVertical: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	address: { ...t.type.code, fontSize: t.font.xs, color: t.color.muted, flex: 1 },
	screen: { width: "100%", backgroundColor: t.color.raised, alignItems: "center", justifyContent: "center" },
	media: { position: "absolute", top: 0, start: 0, end: 0, bottom: 0 },
	touch: { position: "absolute", top: 0, start: 0, end: 0, bottom: 0 },
	dim: { opacity: 0.45 },
	overlay: { alignItems: "center", gap: t.space.sm, padding: t.space.lg, maxWidth: 320 },
	overlayTitle: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg, textAlign: "center" },
	overlayText: { ...t.type.meta, color: t.color.muted, textAlign: "center" },
	banner: { gap: t.space.sm, padding: t.space.lg, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	bannerOffered: { backgroundColor: alpha(t.color.warning, 0.1) },
	bannerPerson: { backgroundColor: alpha(t.color.fg, 0.05) },
	bannerText: { ...t.type.body, color: t.color.fg },
	bannerStrong: { fontWeight: t.weight.semibold },
	row: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm, alignItems: "center" },
	why: { ...t.type.meta, color: t.color.faint },
	rec: { ...t.type.meta, color: t.color.danger },
} as const))

const ratios = { "16/9": 16 / 9, "16/10": 16 / 10, "4/3": 4 / 3 } as const

export const ComputerView = Native.component(ComputerViewLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const read = localeRead(h)
		const locale = props.locale ?? read?.locale ?? "en-US"
		const pending = pendingOf(props.outcome)
		const refusal = refusalOf(props.outcome)
		const source = props.source ?? null
		const state = stateWords[props.state]
		const badge: { readonly tone: Tone; readonly label: string } =
			props.stateLabel !== undefined ? { tone: state.tone, label: props.stateLabel }
				: props.control === "offered" && running(props) ? { tone: "warning", label: t(h, "computer.needsYou") }
				: props.control === "person" && running(props) ? { tone: "accent", label: t(h, "computer.youHaveControl2") }
				: { tone: state.tone, label: t(h, state.label) }
		const takeShown = model.confirmingTake || (model.confirming === null && model.shown === "take")
		const confirming = model.shown === null || takeShown ? undefined : actionOf(props, model.shown)
		const dim = props.state === "asleep" || props.state === "offline" || props.state === "reconnecting" || props.state === "maintenance" || props.state === "ended"
		const alt = `${props.label}${props.url === undefined ? "" : `, showing ${props.url}`}`
		// a phone shows the latest frame; a recording shows its poster and an interactive view nothing to touch
		const still = source === null ? null : source._tag === "Image" ? source.src : source._tag === "Video" ? (source.poster ?? null) : null
		const showsMedia = still !== null && props.state !== "unassigned" && props.state !== "booting"
		const recording = props.recording

		const overlay = ((): { readonly title: string; readonly text: string | undefined } | undefined => {
			const title = (fallback: string) => props.stateLabel ?? fallback
			switch (props.state) {
				case "unassigned": return { title: title(t(h, state.label)), text: props.reason ?? t(h, "computer.aComputerIsSet") }
				case "booting": return { title: title("Starting the computer…"), text: props.reason }
				case "asleep": return { title: title(t(h, state.label)), text: props.reason ?? t(h, "computer.itWakesWhenThe") }
				case "maintenance": return { title: title(t(h, state.label)), text: props.reason }
				case "reconnecting": return { title: title("Reconnecting…"), text: props.reason ?? t(h, "computer.theViewDroppedThe") }
				case "offline": return { title: title("Lost connection"), text: props.reason ?? t(h, "computer.thisViewCanT") }
				case "ended": return { title: title("Session ended"), text: props.reason }
				default:
					return source === null ? { title: t(h, "computer.nothingOnScreenYet"), text: props.reason }
						: source._tag === "Frame" ? { title: "You're driving in the browser", text: "Open this on a computer to use the screen." }
						: undefined
			}
		})()

		return h.view.style(s.root).prop("testID", `computer-${props.id}`).children(
			h.view.style(s.head).children(
				h.text.style(s.title).prop("role", "heading").children(props.label),
				StatusBadge(h, badge),
			),
			props.activity !== undefined && h.text.style(s.activity).prop("accessibilityLiveRegion", "polite").children(props.activity),
			recording?.state === "recording" && h.text.style(s.rec).children(
				recording.endsAt === undefined ? t(h, "computer.recording") : `${t(h, "computer.recording")} · stops at ${formatTime(recording.endsAt, { locale, timeZone: props.timeZone }, { hour: "numeric", minute: "2-digit" })}`,
			),
			recording?.state === "processing" && h.text.style(s.activity).children(recording.note ?? t(h, "computer.processingTheRecording")),
			((props.can.includes("record") && recording !== undefined && recording.state !== "processing") || (props.actions ?? []).length > 0) && h.view.style(s.row).children(
				props.can.includes("record") && recording?.state === "off" && Button(h, {
					label: t(h, "computer.recordATask"), size: "sm", emphasis: "outline", busy: pending === "record", busyLabel: t(h, "computer.starting"),
					disabled: !canRecord(props, true), onPress: ComputerViewMessage.ClickedStartRecording(),
				}),
				props.can.includes("record") && recording?.state === "recording" && Button(h, {
					label: t(h, "computer.stopRecording"), size: "sm", tone: "danger", emphasis: "outline", busy: pending === "record", busyLabel: t(h, "computer.stopping"),
					disabled: !canRecord(props, false), onPress: ComputerViewMessage.ClickedStopRecording(),
				}),
				...(props.actions ?? []).map((a) => h.view.key(`action-${a.id}`).style(s.row).children(
					Button(h, { label: pending === a.id ? `${a.label}…` : a.label, size: "sm", emphasis: "ghost", tone: a.confirm === undefined ? "neutral" : "danger", disabled: !canAct(props, a.id), onPress: ComputerViewMessage.ClickedAction({ action: a.id }) }),
					a.disabled !== undefined && h.text.style(s.why).children(a.disabled),
				)),
			),
			refusal !== null && Callout(h, { tone: "danger" }, refusal),
			h.view.style({ ...s.window, ...(props.control === "person" ? s.windowPerson : props.control === "offered" ? s.windowOffered : {}) }).children(
				props.url !== undefined && h.view.style(s.bar).prop("accessible", true).prop("accessibilityLabel", `${t(h, "computer.address")}: ${props.url}`).children(
					h.text.style(s.address).prop("numberOfLines", 1).children(props.url),
				),
				h.view.style({ ...s.screen, aspectRatio: ratios[props.aspect ?? "16/10"] }).prop("accessibilityState", a11yState({ busy: props.state === "booting" || props.state === "maintenance" })).children(
					showsMedia && Image(h, { source: { uri: still }, resizeMode: "contain" }).style({ ...s.media, ...(dim ? s.dim : {}) }).prop("accessibilityLabel", alt).prop("accessible", true).prop("role", "img"),
					// while the person drives, each tap on the screen counts as use
					showsMedia && props.control === "person" && Pressable(h, { onPress: ComputerViewMessage.UsedScreen() }).style(s.touch).prop("accessible", false).prop("testID", "screen-surface"),
					overlay !== undefined && h.view.style(s.overlay).children(
						h.text.style(s.overlayTitle).children(overlay.title),
						overlay.text !== undefined && h.text.style(s.overlayText).children(overlay.text),
						props.state === "offline" && props.can.includes("reconnect") && Button(h, {
							label: t(h, "computer.reconnect"), size: "sm", busy: pending === "reconnect", busyLabel: t(h, "computer.reconnecting"),
							disabled: !canReconnect(props), onPress: ComputerViewMessage.ClickedReconnect(),
						}),
					),
				),
				props.control === "offered" && h.view.style({ ...s.banner, ...s.bannerOffered }).prop("role", "alert").children(
					h.text.style(s.bannerText).children(h.text.style(s.bannerStrong).children(t(h, "computer.theAgentNeedsYou")), props.controlNote ?? t(h, "computer.takeOverToFinish")),
					props.can.includes("take") && Button(h, { label: t(h, "computer.takeOver"), tone: "primary", busy: pending === "take", busyLabel: t(h, "computer.takingOver"), disabled: !canTake(props), onPress: ComputerViewMessage.ClickedTakeControl(), testID: "take-over" }),
				),
				props.control === "person" && h.view.style({ ...s.banner, ...s.bannerPerson }).prop("accessibilityLiveRegion", "polite").children(
					h.text.style(s.bannerText).children(h.text.style(s.bannerStrong).children(t(h, "computer.youHaveControl")), props.controlNote ?? t(h, "computer.theAgentWaitsUntil")),
					props.can.includes("return") && Button(h, { label: t(h, "computer.handBack"), tone: "primary", busy: pending === "return", busyLabel: t(h, "computer.handingBack"), disabled: !canReturn(props), onPress: ComputerViewMessage.ClickedReturnControl(), testID: "hand-back" }),
				),
				props.control === "agent" && props.can.includes("take") && running(props) && h.view.style(s.banner).children(
					h.text.style(s.overlayText).children(t(h, "computer.youReWatchingTaking")),
					Button(h, { label: t(h, "computer.takeControl"), size: "sm", emphasis: "outline", busy: pending === "take", busyLabel: t(h, "computer.takingControl"), disabled: !canTake(props), onPress: ComputerViewMessage.ClickedTakeControl() }),
				),
			),
			ConfirmDialog(h, {
				key: "computer-confirm",
				open: model.confirmingTake || model.confirming !== null,
				title: takeShown ? t(h, "computer.takeControlFromThe") : (confirming?.confirm?.title ?? ""),
				description: takeShown ? "The agent stops where it is until you hand control back." : (confirming?.confirm?.description ?? ""),
				confirmLabel: takeShown ? t(h, "computer.takeControl") : (confirming?.label ?? t(h, "computer.confirm")),
				onCancel: ComputerViewMessage.ClickedCancel(),
				onConfirm: takeShown ? ComputerViewMessage.ConfirmedTakeControl() : ComputerViewMessage.ConfirmedAction(),
			}),
		)
	},
})
