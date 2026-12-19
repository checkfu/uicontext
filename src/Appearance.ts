import { Command, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { RadioGroup as KitRadioGroup } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Effect, Option, Schema } from "effect"
import {
	AppearanceEvents,
	AppearanceLogic,
	AppearanceMessage,
	personalDensityChoices,
	personalSchemeChoices,
	themesOf,
	workspaceEditable,
} from "./Appearance.core.ts"
import {
	type AppearanceTheme,
	defaultPersonal,
	densityChoices,
	PersonalAppearance,
	type ResolvedAppearance,
	schemeChoices,
} from "./domain/Appearance.ts"
import { pendingOf, refusalOf } from "./domain/Outcome.ts"
import { createAppTheme, themeAttrs } from "./AppTheme.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { defaultTheme } from "./themeValues.ts"
import { labels } from "./Locale.ts"
import { appearanceLabels } from "./locale/en/appearance.ts"
import { liveRegion, type Style, sx } from "./Sx.ts"
import * as themes from "./themes.stylex.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"

export { AppearanceEvents, AppearanceProps } from "./Appearance.core.ts"
export {
	type AppearanceDensity,
	type AppearanceScheme,
	type AppearanceTheme,
	appearanceThemes,
	defaultAppearance,
	defaultPersonal,
	PersonalAppearance,
	type ResolvedAppearance,
	resolveAppearance,
	WorkspaceAppearance,
} from "./domain/Appearance.ts"

// Appearance: the workspace's theme, light or dark and density, which everyone sees, and this
// person's own light or dark and density here, which win on their screen. Each theme is a card drawn
// in that theme. The app keeps both and applies them to its shell with `appearanceAttrs`:
//
//   Appearance(h, { props: { workspace, personal, readOnly }, onEmit: { RequestedWorkspace: ..., RequestedPersonal: ... } })
//   h.div.attrs(appearanceAttrs(resolveAppearance(workspace, personal), styles.shell)).children(...)

const { t } = labels(appearanceLabels)

const themeStyles: Readonly<Record<AppearanceTheme, ReadonlyArray<Style>>> = {
	default: [],
	midnight: themes.midnight,
	ink: themes.ink,
	slate: themes.slate,
	paper: themes.paper,
	parchment: themes.parchment,
	carbon: themes.carbon,
	glass: themes.glass,
	sunburst: themes.sunburst,
	roomy: themes.roomy,
	dense: themes.dense,
}

/** Rows and controls a step tighter; a finger still gets 44 points. */
export const compactDensity = stylex.createTheme(density, {
	row: { default: "30px", "@media (pointer: coarse)": "max(30px, 44px)" },
	control: { default: "28px", "@media (pointer: coarse)": "max(28px, 44px)" },
	sidebar: "232px",
	header: "44px",
	content: "1120px",
	prose: "680px",
})

/**
 * The attributes that put a resolved appearance on the app's shell: its theme, scheme and density.
 * "system" sets no scheme, so the page's own pick (or the device's) still holds.
 */
export const appearanceAttrs = (appearance: ResolvedAppearance, ...own: ReadonlyArray<Style>) =>
	sx(...themeStyles[appearance.theme], appearance.scheme !== "system" && themes.scheme[appearance.scheme], appearance.density === "compact" && compactDensity, ...own)

const PERSONAL_KEY = "uicontext-appearance"
const decodePersonal = Schema.decodeUnknownOption(Schema.fromJsonString(PersonalAppearance))

/** This browser's saved picks, or the workspace's when there are none. */
export const readPersonalAppearance = (): PersonalAppearance => {
	try {
		const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(PERSONAL_KEY)
		return saved === null ? defaultPersonal : Option.getOrElse(decodePersonal(saved), () => defaultPersonal)
	} catch {
		return defaultPersonal
	}
}

/** Keeps this person's picks in this browser: `$.run(SavePersonalAppearance.make({ personal }).pipe(Command.asNoop))`. */
export const SavePersonalAppearance = /* @__PURE__ */ Command.make("uicontext/SavePersonalAppearance", { args: { personal: PersonalAppearance } }, ({ personal }) =>
	Effect.sync(() => {
		try {
			if (personal.scheme === "workspace" && personal.density === "workspace") localStorage.removeItem(PERSONAL_KEY)
			else localStorage.setItem(PERSONAL_KEY, JSON.stringify(personal))
		} catch {
			// storage is off: the pick still holds on this page
		}
	}),
)

const styles = stylex.create({
	root: { display: "grid", gap: space.xxl, minWidth: 0 },
	section: { display: "grid", gap: space.lg, minWidth: 0, margin: 0, padding: 0, borderWidth: 0 },
	head: { display: "grid", gap: space.xxs },
	heading: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg },
	note: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: leading.body },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	busy: { opacity: 0.6, transition: `opacity ${motion.base} ${motion.easeOut}` },
	cards: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 120px), 1fr))", gap: space.md },
	card: {
		display: "grid",
		gap: space.sm,
		padding: space.sm,
		textAlign: "start",
		fontFamily: "inherit",
		color: color.fg,
		backgroundColor: color.panel,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		borderRadius: corner.card,
		cursor: { default: "pointer", ":disabled": "default" },
		transitionProperty: "border-color, box-shadow, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	picked: { borderColor: color.accent, boxShadow: `0 0 0 1px ${color.accent}` },
	locked: { cursor: "default" },
	// the preview takes its own theme's colors, so each card shows what picking it looks like
	preview: {
		display: "grid",
		gridTemplateColumns: "28% 1fr",
		blockSize: 64,
		overflow: "hidden",
		backgroundColor: color.app,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
	},
	side: { backgroundColor: color.sidebar, borderInlineEndWidth: stroke.hairline, borderInlineEndStyle: "solid", borderInlineEndColor: color.line },
	main: { display: "grid", alignContent: "start", gap: 5, padding: space.md },
	panel: { display: "grid", gap: space.xs, padding: space.sm, backgroundColor: color.panel, borderRadius: corner.tag, boxShadow: elevation.card },
	line: { blockSize: 4, borderRadius: corner.pill, backgroundColor: color.lineStrong },
	short: { inlineSize: "60%" },
	accent: { inlineSize: 24, blockSize: 6, borderRadius: corner.pill, backgroundColor: color.accent },
	words: { display: "grid", gap: 1, paddingInline: space.xxs, minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	about: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	rows: { display: "grid", gap: space.md },
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm, minBlockSize: density.control },
	// a control that wraps under its label keeps to the end
	control: { marginInlineStart: "auto" },
	label: { fontSize: font.base, color: color.fg },
})

// "default" sets no theme, so it would show whatever theme is around it; its preview names the token set's own colors
const plain = defaultTheme.color
const defaultLook = createAppTheme({ accent: plain.accent, color: { app: plain.app, sidebar: plain.sidebar, panel: plain.panel, line: plain.line, lineStrong: plain.lineStrong } })

const Preview = <M>(h: Html.H<M>, theme: AppearanceTheme, scheme: ResolvedAppearance["scheme"]) => {
	const attrs = sx(...themeStyles[theme], scheme !== "system" && themes.scheme[scheme], styles.preview)
	return h.span.attrs({ "aria-hidden": "true", ...(theme === "default" ? themeAttrs(defaultLook, attrs) : attrs) }).children(
		h.span.attrs(sx(styles.side)),
		h.span.attrs(sx(styles.main)).children(
			h.span.attrs(sx(styles.panel)).children(h.span.attrs(sx(styles.line)), h.span.attrs(sx(styles.line, styles.short))),
			h.span.attrs(sx(styles.accent)),
		),
	)
}

const Row = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, label: string, control: C) =>
	h.div.attrs(sx(styles.row)).children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.label) }).children(label), h.div.attrs(sx(styles.control)).children(control))

/** The appearance setting: the workspace's look, and this person's own picks. */
export const Appearance = /* @__PURE__ */ Html.component(AppearanceLogic).make({
	view: (h) => {
		const props = h.props
		const { workspace, personal } = props
		const pending = pendingOf(props.outcome)
		const refusal = refusalOf(props.outcome)
		const locked = props.readOnly !== undefined
		const editable = workspaceEditable(props)
		return h.div.attrs(sx(styles.root)).children(
			h.section.attrs({ "aria-labelledby": h.id("workspace"), "aria-busy": pending === "workspace" ? "true" : undefined, ...sx(styles.section) }).children(
				h.div.attrs(sx(styles.head)).children(
					h.h3.attrs({ id: h.id("workspace"), ...sx(styles.heading) }).children(t(h, "appearance.workspace")),
					h.p.attrs(sx(styles.note)).children(props.readOnly ?? t(h, "appearance.workspaceNote")),
				),
				KitRadioGroup(h, {
					key: "theme",
					props: { value: workspace.theme, items: themesOf(props.themes).map((t) => ({ value: t.value, disabled: false })), disabled: false, readOnly: !editable },
					onEmit: { Picked: ({ value }) => AppearanceMessage.PickedTheme({ theme: value }) },
					view: (group) =>
						group.root(h.div).attrs({ "aria-label": t(h, "appearance.theme"), ...sx(styles.cards, pending === "workspace" && styles.busy) }).children(
							...themesOf(props.themes).map((t) =>
								group.radio({ element: h.button, value: t.value }).attrs(sx(styles.card, workspace.theme === t.value && styles.picked, locked && styles.locked)).children(
									Preview(h, t.value, workspace.scheme),
									h.span.attrs(sx(styles.words)).children(h.span.attrs(sx(styles.name)).children(t.label), h.span.attrs(sx(styles.about)).children(t.description)),
								),
							),
						),
				}),
				h.div.attrs(sx(styles.rows)).children(
					Row(h, t(h, "appearance.scheme"), SegmentedControl(h, { key: "scheme", label: t(h, "appearance.scheme"), size: "sm", value: workspace.scheme, options: schemeChoices, readOnly: !editable, onChange: (scheme) => AppearanceMessage.PickedScheme({ scheme }) })),
					Row(h, t(h, "appearance.density"), SegmentedControl(h, { key: "density", label: t(h, "appearance.density"), size: "sm", value: workspace.density, options: densityChoices, readOnly: !editable, onChange: (density) => AppearanceMessage.PickedDensity({ density }) })),
				),
				h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.error) }).children(props.outcome?.request === "workspace" ? refusal : null),
			),
			personal !== undefined &&
				h.section.attrs({ "aria-labelledby": h.id("personal"), ...sx(styles.section) }).children(
					h.div.attrs(sx(styles.head)).children(
						h.h3.attrs({ id: h.id("personal"), ...sx(styles.heading) }).children(t(h, "appearance.device")),
						h.p.attrs(sx(styles.note)).children(t(h, "appearance.deviceNote")),
					),
					h.div.attrs(sx(styles.rows)).children(
						Row(h, t(h, "appearance.scheme"), SegmentedControl(h, { key: "own-scheme", label: t(h, "appearance.ownScheme"), size: "sm", value: personal.scheme, options: personalSchemeChoices, onChange: (scheme) => AppearanceMessage.PickedOwnScheme({ scheme }) })),
						Row(h, t(h, "appearance.density"), SegmentedControl(h, { key: "own-density", label: t(h, "appearance.ownDensity"), size: "sm", value: personal.density, options: personalDensityChoices, onChange: (density) => AppearanceMessage.PickedOwnDensity({ density }) })),
					),
					h.p.attrs({ role: "alert", ...sx(liveRegion.quiet, styles.error) }).children(props.outcome?.request === "personal" ? refusal : null),
				),
		)
	},
})
