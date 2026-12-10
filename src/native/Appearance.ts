import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import {
	AppearanceLogic,
	AppearanceMessage,
	personalSchemeChoices,
	themesOf,
	workspaceEditable,
} from "../Appearance.core.ts"
import { densityChoices, type ResolvedAppearance, schemeChoices } from "../domain/Appearance.ts"
import { pendingOf, refusalOf } from "../domain/Outcome.ts"
import { labels } from "../locale/labels.ts"
import { appearanceLabels } from "../locale/en/appearance.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Icon } from "./Icon.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { type ThemeProviderProps, themed, themeFor, themeOf, pressFeedback } from "./Theme.ts"

export { AppearanceEvents, AppearanceProps } from "../Appearance.core.ts"

// Appearance on a phone: the same choices and requests as the browser's (../Appearance.core.ts).
// Each theme is a row with a swatch drawn in that theme's colors; light or dark is a segmented
// control. A person's own density isn't offered: a phone's rows stay touch-sized.
//
//   Appearance(h, { props: { workspace, personal, readOnly }, onEmit: { RequestedWorkspace: ..., RequestedPersonal: ... } })
//   ThemeProvider(h, { props: appearanceTheme(resolveAppearance(workspace, personal)), view: ... })

/** The theme provider's props for a resolved appearance. */
export const appearanceTheme = (appearance: ResolvedAppearance): ThemeProviderProps => ({ name: appearance.theme, scheme: appearance.scheme })

const { t: tr } = labels(appearanceLabels)

const styles = themed((t) => ({
	root: { gap: t.space.xl },
	section: { gap: t.space.lg },
	head: { gap: t.space.xxs },
	title: { ...t.type.control, fontSize: t.font.base, fontWeight: t.weight.semibold, color: t.color.fg },
	note: { ...t.type.meta, color: t.color.muted },
	card: {
		backgroundColor: t.color.panel,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.card,
		borderCurve: "continuous",
		overflow: "hidden",
	},
	row: { flexDirection: "row", alignItems: "center", gap: t.space.lg, minHeight: t.density.row + t.space.md, paddingHorizontal: t.space.lg, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	first: { borderTopWidth: 0 },
	busy: { opacity: 0.6 },
	pressed: { backgroundColor: t.color.hover },
	words: { flex: 1, minWidth: 0 },
	name: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.medium, color: t.color.fg },
	about: { ...t.type.meta, color: t.color.muted },
	check: { width: 18, alignItems: "center" },
	field: { gap: t.space.xs },
	label: { ...t.type.meta, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

// a theme's swatch: its canvas, a card on it and its accent, in the scheme the workspace shows
const swatch = <M>(h: Native.H<M>, name: string, scheme: "light" | "dark") => {
	const t = themeFor({ name, scheme, reduceMotion: false, fonts: {} })
	return h.view
		// fixed shape: a small drawing of a screen in the theme
		.style({ width: 44, height: 32, borderRadius: 6, backgroundColor: t.color.app, borderWidth: 1, borderColor: t.color.line, padding: 5, gap: t.space.xs, overflow: "hidden" })
		.prop("importantForAccessibility", "no-hide-descendants")
		.children(
			// fixed shape: a small drawing of a screen in the theme
			h.view.style({ height: 10, borderRadius: 3, backgroundColor: t.color.panel, borderWidth: 1, borderColor: t.color.line }),
			h.view.style({ width: 16, height: 5, borderRadius: t.corner.pill, backgroundColor: t.color.accent }),
		)
}

export const Appearance = Native.component(AppearanceLogic).make({
	view: (h) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const workspace = props.workspace
		const personal = props.personal
		const pending = pendingOf(props.outcome)
		const refusal = refusalOf(props.outcome)
		const editable = workspaceEditable(props)
		const shown = workspace.scheme === "system" ? theme.scheme : workspace.scheme
		return h.view.style(s.root).prop("testID", "appearance").children(
			h.view.style(s.section).children(
				h.view.style(s.head).children(
					h.text.style(s.title).prop("role", "heading").children(tr(h, "appearance.workspace")),
					h.text.style(s.note).children(props.readOnly ?? tr(h, "appearance.workspaceNote")),
				),
				h.view.style({ ...s.card, ...(pending === "workspace" ? s.busy : {}) }).prop("role", "radiogroup").prop("accessibilityLabel", tr(h, "appearance.theme")).children(
					...themesOf(props.themes).map((t, i) => {
						const checked = workspace.theme === t.value
						// a locked row has no press, rather than a disabled Pressable, which would drop `checked` from its state
						return Pressable(h, { ...(editable ? { onPress: AppearanceMessage.PickedTheme({ theme: t.value }) } : {}), props: { ...pressFeedback(s.pressed) } })
							.key(t.value)
							.style({ ...s.row, ...(i === 0 ? s.first : {}) })
							.prop("role", "radio")
							.prop("accessibilityLabel", `${t.label}, ${t.description}`)
							.prop("accessibilityState", a11yState({ checked, disabled: !editable }))
							.prop("testID", `appearance-theme-${t.value}`)
							.children(
								swatch(h, t.value, shown),
								h.view.style(s.words).prop("importantForAccessibility", "no-hide-descendants").children(
									h.text.style(s.name).children(t.label),
									h.text.style(s.about).children(t.description),
								),
								h.view.style(s.check).children(checked ? Icon(h, "check", { size: 16, color: theme.color.accent }) : null),
							)
					}),
				),
				h.view.style(s.field).children(
					h.text.style(s.label).prop("importantForAccessibility", "no").children(tr(h, "appearance.scheme")),
					SegmentedControl(h, { key: "scheme", label: tr(h, "appearance.scheme"), size: "sm", fullWidth: true, value: workspace.scheme, options: schemeChoices, readOnly: !editable, testID: "appearance-scheme", onChange: (scheme) => AppearanceMessage.PickedScheme({ scheme }) }),
				),
				h.view.style(s.field).children(
					h.text.style(s.label).prop("importantForAccessibility", "no").children(tr(h, "appearance.density")),
					SegmentedControl(h, { key: "density", label: tr(h, "appearance.density"), size: "sm", fullWidth: true, value: workspace.density, options: densityChoices, readOnly: !editable, testID: "appearance-density", onChange: (density) => AppearanceMessage.PickedDensity({ density }) }),
				),
				props.outcome?.request === "workspace" && refusal !== null ? h.text.style(s.error).prop("role", "alert").children(refusal) : null,
			),
			personal !== undefined &&
				h.view.style(s.section).children(
					h.view.style(s.head).children(
						h.text.style(s.title).prop("role", "heading").children(tr(h, "appearance.device")),
						h.text.style(s.note).children(tr(h, "appearance.deviceNote")),
					),
					h.view.style(s.field).children(
						h.text.style(s.label).prop("importantForAccessibility", "no").children(tr(h, "appearance.scheme")),
						SegmentedControl(h, { key: "own-scheme", label: tr(h, "appearance.ownScheme"), size: "sm", fullWidth: true, value: personal.scheme, options: personalSchemeChoices, testID: "appearance-own-scheme", onChange: (scheme) => AppearanceMessage.PickedOwnScheme({ scheme }) }),
					),
					props.outcome?.request === "personal" && refusal !== null ? h.text.style(s.error).prop("role", "alert").children(refusal) : null,
				),
		)
	},
})
