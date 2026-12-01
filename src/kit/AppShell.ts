import { Mount, UiSchema, type View } from "@effect/ui"
import { Html, HtmlSubscription } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import * as Agent from "../agent/Agent.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { shellVars } from "./appShell.stylex.ts"

// K-SHELL: the app frame. A sidebar, the main area, and an optional panel on the end side (an agent
// panel, a detail rail). The shell owns the frame: the sidebar's width (drag its edge, or focus the
// edge and use the arrow keys), whether it's collapsed (its button, or Mod+\), and on narrow frames
// the sidebar as a drawer (a native popover: light dismiss, Escape, the top layer). The app owns
// what goes inside, in slots: `sidebar`, `main`, `panel` and `banner`.
//
//   AppShell(h, {
//     props: { label: "Workspace", panelOpen: model.agentOpen, panelLabel: "Agent" },
//     onEmit: { RequestedClosePanel: () => Msg.ClosedAgent(), ResizedSidebar: ({ width }) => Msg.SavedWidth({ width }) },
//     slots: { sidebar: [...], main: Page(...), panel: AgentPanel(...), banner: usage.atLimit && Gate(...) },
//   })
//
// Narrow is the frame's own width (a container query and a ResizeObserver), not the window's, so the
// shell works inside any box. Dragged widths are written on the frame through the CSSOM.

/** Below this frame width the sidebar is a drawer and the panel covers the main area. */
export const NARROW = 768

export const AppShellProps = Schema.Struct({
	/** the sidebar's accessible name: "Workspace" */
	label: Schema.optional(Schema.String),
	/** whether the end panel shows; the app owns it and hears RequestedClosePanel */
	panelOpen: Schema.optional(Schema.Boolean),
	/** the panel's accessible name: "Agent" */
	panelLabel: Schema.optional(Schema.String),
	/**
	 * false: no built-in header row with its close button, for a panel that draws its own header (and
	 * its own close, which the app handles; agents still have ClickedClosePanel)
	 */
	panelHeader: Schema.optional(Schema.Boolean),
	/** widths to start from, in px: a person's saved ones */
	sidebarWidth: Schema.optional(Schema.Number),
	panelWidth: Schema.optional(Schema.Number),
	/** start with the sidebar collapsed */
	collapsed: Schema.optional(Schema.Boolean),
	/** this shell's id for agents */
	agentId: Schema.optional(Schema.String),
})
export type AppShellProps = typeof AppShellProps.Type

const ShellModel = Schema.Struct({
	sidebar: Schema.Number,
	panel: Schema.Number,
	collapsed: Schema.Boolean,
	/** the narrow drawer is open */
	drawer: Schema.Boolean,
	narrow: Schema.Boolean,
})
type ShellModel = typeof ShellModel.Type

const ShellMessage = UiSchema.TaggedEnum({
	/** its buttons, Mod+\, or an agent */
	RequestedToggleSidebar: {},
	ToggledDrawer: { open: Schema.Boolean },
	ClickedSidebarLink: {},
	MeasuredFrame: { narrow: Schema.Boolean },
	DraggedResizer: { side: Schema.Literals(["sidebar", "panel"]), width: Schema.Number, done: Schema.Boolean },
	PressedResizerKey: { side: Schema.Literals(["sidebar", "panel"]), key: Schema.String },
	ClickedClosePanel: {},
})

export const AppShellEvents = UiSchema.TaggedEnum({
	ToggledSidebar: { collapsed: Schema.Boolean },
	ResizedSidebar: { width: Schema.Number },
	ResizedPanel: { width: Schema.Number },
	RequestedClosePanel: {},
})

const LIMITS = { sidebar: { min: 200, max: 420 }, panel: { min: 300, max: 720 } } as const
const STEP = 16

const clamp = (side: "sidebar" | "panel", width: number) =>
	Math.round(Math.min(LIMITS[side].max, Math.max(LIMITS[side].min, width)))

/** The custom property behind a StyleX var: `var(--x1a2b)` → `--x1a2b`. */
const propertyOf = (variable: string) => /var\((--[^,)\s]+)/u.exec(variable)?.[1] ?? variable

/** Writes the widths on the frame through the CSSOM, and reports when the frame turns narrow or wide. */
const Frame = Mount.makeStream(
	"AppShell.Frame",
	{ args: { sidebar: Schema.Number, panel: Schema.Number } },
	(node: HTMLElement, _args, changes) =>
		Stream.merge(
			changes.pipe(
				Stream.tap(({ sidebar, panel }) =>
					Effect.sync(() => {
						node.style.setProperty(propertyOf(shellVars.sidebar), `${sidebar}px`)
						node.style.setProperty(propertyOf(shellVars.panel), `${panel}px`)
					}),
				),
				Stream.drain,
			),
			Stream.callback<boolean>((queue) =>
				Effect.acquireRelease(
					Effect.sync(() => {
						const observer = new ResizeObserver(() => {
							Queue.offerUnsafe(queue, node.getBoundingClientRect().width < NARROW)
						})
						observer.observe(node)
						return observer
					}),
					(observer) => Effect.sync(() => observer.disconnect()),
				),
			).pipe(Stream.changes),
		).pipe(Stream.map((narrow) => ShellMessage.MeasuredFrame({ narrow }))),
)

/** Dragging a resizer: the width it asks for, from the frame's edge on that side. */
const Drag = Mount.makeStream(
	"AppShell.Drag",
	{ args: { side: Schema.Literals(["sidebar", "panel"]) } },
	(node: HTMLElement, args) =>
		Stream.callback<{ readonly width: number; readonly done: boolean }>((queue) =>
			Effect.acquireRelease(
				Effect.sync(() => {
					const widthAt = (x: number) => {
						const frame = node.closest<HTMLElement>("[data-shell-frame]")?.getBoundingClientRect()
						if (frame === undefined) return 0
						const rtl = getComputedStyle(node).direction === "rtl"
						const fromStart = args.side === "sidebar" ? !rtl : rtl
						return fromStart ? x - frame.left : frame.right - x
					}
					const move = (event: PointerEvent) => {
						Queue.offerUnsafe(queue, { width: widthAt(event.clientX), done: false })
					}
					const up = (event: PointerEvent) => {
						node.removeEventListener("pointermove", move)
						node.removeEventListener("pointerup", up)
						Queue.offerUnsafe(queue, { width: widthAt(event.clientX), done: true })
					}
					const down = (event: PointerEvent) => {
						if (event.button !== 0) return
						event.preventDefault()
						node.setPointerCapture(event.pointerId)
						node.addEventListener("pointermove", move)
						node.addEventListener("pointerup", up)
					}
					node.addEventListener("pointerdown", down)
					return () => {
						node.removeEventListener("pointerdown", down)
						node.removeEventListener("pointermove", move)
						node.removeEventListener("pointerup", up)
					}
				}),
				(cleanup) => Effect.sync(cleanup),
			),
		).pipe(Stream.map(({ width, done }) => ShellMessage.DraggedResizer({ side: args.side, width, done }))),
)

/** A click on a link inside the drawer closes it: the person is going somewhere. */
const CloseOnLink = Mount.makeStream("AppShell.CloseOnLink", {}, (node: HTMLElement) =>
	Stream.callback<null>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const click = (event: MouseEvent) => {
					if (event.composedPath().some((node) => (node as Partial<HTMLAnchorElement>).tagName === "A")) {
						Queue.offerUnsafe(queue, null)
					}
				}
				node.addEventListener("click", click)
				return () => node.removeEventListener("click", click)
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	).pipe(Stream.map(() => ShellMessage.ClickedSidebarLink())),
)

const ShellAgent = Agent.contract({
	component: "AppShell",
	message: ShellMessage,
	id: (props: AppShellProps) => props.agentId ?? "shell",
	label: (_model: ShellModel, props) => props.label ?? "App",
	snapshot: {
		schema: Schema.Struct({
			sidebar: Schema.Literals(["shown", "collapsed", "drawer open", "drawer closed"]),
			sidebarWidth: Schema.Number,
			panel: Schema.Boolean,
		}),
		from: (model, props) => ({
			sidebar: model.narrow
				? model.drawer
					? ("drawer open" as const)
					: ("drawer closed" as const)
				: model.collapsed
					? ("collapsed" as const)
					: ("shown" as const),
			sidebarWidth: model.sidebar,
			panel: props.panelOpen === true,
		}),
	},
	actions: {
		RequestedToggleSidebar: { description: "Show or hide the sidebar" },
		ClickedClosePanel: { description: "Close the side panel", enabled: (_model, props) => props.panelOpen === true },
	},
})

const narrowQuery = `@container shell (max-width: ${NARROW - 1}px)`

const styles = stylex.create({
	frame: {
		containerType: "size",
		containerName: "shell",
		height: "100%",
		minHeight: 0,
		backgroundColor: color.app,
		color: color.fg,
		fontFamily: font.sans,
		fontSize: font.base,
	},
	inner: {
		position: "relative",
		display: "flex",
		flexDirection: { default: "row", [narrowQuery]: "column" },
		height: "100%",
	},
	// the rail: a slim column while the sidebar is collapsed; on narrow frames, a bar on top
	rail: {
		display: { default: "none", [narrowQuery]: "flex" },
		flexShrink: 0,
		flexDirection: { default: "column", [narrowQuery]: "row" },
		alignItems: "center",
		gap: space.xs,
		paddingBlock: space.md,
		paddingInline: { default: space.xs, [narrowQuery]: space.md },
		borderBottomWidth: { default: 0, [narrowQuery]: 1 },
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	railShown: { display: "flex" },
	sidebar: {
		boxSizing: "border-box",
		display: { default: "flex", [narrowQuery]: { default: "none", ":popover-open": "flex" } },
		flexDirection: "column",
		flexShrink: 0,
		position: { default: "relative", [narrowQuery]: "fixed" },
		// above the page beside it, so the resize edge, which overhangs the page, takes the pointer
		zIndex: { default: 1, [narrowQuery]: "auto" },
		inset: { default: "auto", [narrowQuery]: "0 auto 0 0" },
		width: { default: shellVars.sidebar, [narrowQuery]: "min(320px, 86vw)" },
		height: "100%",
		maxHeight: "none",
		margin: 0,
		padding: 0,
		overflow: "visible",
		borderWidth: 0,
		borderInlineEndWidth: { default: 0, [narrowQuery]: 1 },
		borderInlineEndStyle: "solid",
		borderInlineEndColor: color.line,
		backgroundColor: { default: "transparent", [narrowQuery]: color.panel },
		color: "inherit",
		boxShadow: { default: "none", [narrowQuery]: shadow.lg },
		// none on wide frames: a translate makes a stacking context, and the page would cover the edge
		translate: {
			default: "none",
			[narrowQuery]: { default: "-100% 0", ":popover-open": { default: "0 0", "@starting-style": "-100% 0" } },
		},
		transitionProperty: "translate, display, overlay",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.ease,
		transitionBehavior: "allow-discrete",
		"::backdrop": { backgroundColor: "rgb(0 0 0 / 0.4)" },
	},
	sidebarCollapsed: {
		display: { default: "none", [narrowQuery]: { default: "none", ":popover-open": "flex" } },
	},
	sidebarHeader: {
		display: "flex",
		flexShrink: 0,
		alignItems: "center",
		gap: space.xs,
		paddingInline: space.md,
		paddingBlockStart: space.md,
		paddingBlockEnd: space.xs,
	},
	sidebarHeaderContent: { flexGrow: 1, minWidth: 0 },
	sidebarBody: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto" },
	toggle: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 28,
		height: 28,
		padding: 0,
		borderWidth: 0,
		borderRadius: radius.md,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: { default: color.muted, ":hover": color.fg },
		fontSize: font.base,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	resizer: {
		position: "absolute",
		top: 0,
		bottom: 0,
		width: 9,
		zIndex: 1,
		display: { default: "block", [narrowQuery]: "none" },
		cursor: "col-resize",
		touchAction: "none",
		outline: { default: "none", ":focus": "2px solid transparent" },
		backgroundImage: {
			default: "none",
			":hover": `linear-gradient(${color.lineStrong}, ${color.lineStrong})`,
			":focus-visible": `linear-gradient(${color.focusRing}, ${color.focusRing})`,
		},
		backgroundSize: "2px 100%",
		backgroundPosition: "center",
		backgroundRepeat: "no-repeat",
	},
	resizerEnd: { insetInlineEnd: -5 },
	resizerStart: { insetInlineStart: -5 },
	main: {
		position: "relative",
		display: "flex",
		flexDirection: "column",
		flexGrow: 1,
		minWidth: 0,
		minHeight: 0,
		marginBlock: { default: space.md, [narrowQuery]: 0 },
		marginInlineEnd: { default: space.md, [narrowQuery]: 0 },
		overflow: "hidden",
		borderRadius: { default: radius.xl, [narrowQuery]: 0 },
		borderWidth: { default: 1, [narrowQuery]: 0 },
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: { default: shadow.sm, [narrowQuery]: "none" },
	},
	mainBody: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 },
	panel: {
		boxSizing: "border-box",
		position: { default: "relative", [narrowQuery]: "absolute" },
		insetBlock: { default: "auto", [narrowQuery]: 0 },
		insetInlineEnd: { default: "auto", [narrowQuery]: 0 },
		zIndex: { default: "auto", [narrowQuery]: 2 },
		display: "flex",
		flexDirection: "column",
		flexShrink: 0,
		width: { default: shellVars.panel, [narrowQuery]: "min(440px, 100%)" },
		marginBlock: { default: space.md, [narrowQuery]: 0 },
		marginInlineEnd: { default: space.md, [narrowQuery]: 0 },
		borderRadius: { default: radius.xl, [narrowQuery]: 0 },
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: { default: shadow.sm, [narrowQuery]: shadow.lg },
	},
	panelHeader: {
		display: "flex",
		justifyContent: "flex-end",
		paddingInline: space.md,
		paddingTop: space.md,
	},
	panelBody: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto" },
	icon: { width: 16, height: 16, fill: "none", stroke: "currentColor", strokeWidth: 1.5 },
})

const SidebarIcon = <M>(h: Html.H<M>) =>
	h.svg
		.attrs({ viewBox: "0 0 16 16", "aria-hidden": "true", ...sx(styles.icon) })
		.children(
			h.rect.attrs({ x: "1.75", y: "2.75", width: "12.5", height: "10.5", rx: "2" }),
			h.path.attrs({ d: "M6 3v10" }),
		)

const CloseIcon = <M>(h: Html.H<M>) =>
	h.svg
		.attrs({ viewBox: "0 0 16 16", "aria-hidden": "true", ...sx(styles.icon) })
		.children(h.path.attrs({ d: "M4 4l8 8M12 4l-8 8" }))

const resize = (side: "sidebar" | "panel", width: number) =>
	side === "sidebar" ? { sidebar: clamp(side, width) } : { panel: clamp(side, width) }

/**
 * The component itself. Apps call `AppShell` below, which types the slots as `h.div.children` does;
 * this is for tests and scenes that name the component.
 */
export const AppShellComponent = Html.component({
	name: "AppShell",
	props: AppShellProps,
	model: ShellModel,
	message: ShellMessage,
	events: AppShellEvents,
	slots: ["sidebar", "sidebarHeader", "main", "panel", "banner"],
}).make({
	init: ($) => ({
		sidebar: clamp("sidebar", $.props.sidebarWidth ?? 244),
		panel: clamp("panel", $.props.panelWidth ?? 380),
		collapsed: $.props.collapsed === true,
		drawer: false,
		narrow: false,
	}),
	subscriptions: ($) => [
		ShellAgent($),
		HtmlSubscription.onDocument(
			"keydown",
			({ key, ctrl, meta, alt, shift, defaultPrevented }) =>
				key === "\\" && (ctrl || meta) && !alt && !shift && !defaultPrevented
					? ShellMessage.RequestedToggleSidebar()
					: undefined,
			{ preventDefault: true },
		),
	],
	update: {
		RequestedToggleSidebar: ($) => {
			if ($.model.narrow) return $.evolve({ drawer: !$.model.drawer })
			const collapsed = !$.model.collapsed
			return $.evolve({ collapsed }).emit(AppShellEvents.ToggledSidebar({ collapsed }))
		},
		ToggledDrawer: ($, { open }) => $.evolve({ drawer: open && $.model.narrow }),
		ClickedSidebarLink: ($) => ($.model.drawer ? $.evolve({ drawer: false }) : $.model),
		MeasuredFrame: ($, { narrow }) => $.evolve({ narrow, drawer: narrow && $.model.drawer }),
		DraggedResizer: ($, { side, width, done }) => {
			const next = $.evolve(resize(side, width))
			if (!done) return next
			const settled = clamp(side, width)
			return next.emit(
				side === "sidebar"
					? AppShellEvents.ResizedSidebar({ width: settled })
					: AppShellEvents.ResizedPanel({ width: settled }),
			)
		},
		PressedResizerKey: ($, { side, key }) => {
			const current = side === "sidebar" ? $.model.sidebar : $.model.panel
			// the panel sits on the end side: ArrowLeft widens it
			const grow = side === "sidebar" ? key === "ArrowRight" : key === "ArrowLeft"
			const shrink = side === "sidebar" ? key === "ArrowLeft" : key === "ArrowRight"
			const width = grow
				? current + STEP
				: shrink
					? current - STEP
					: key === "Home"
						? LIMITS[side].min
						: key === "End"
							? LIMITS[side].max
							: null
			if (width === null) {
				if (key === "Enter" && side === "sidebar" && !$.model.narrow) {
					return $.evolve({ collapsed: true }).emit(AppShellEvents.ToggledSidebar({ collapsed: true }))
				}
				return $.model
			}
			const settled = clamp(side, width)
			return $.evolve(resize(side, settled)).emit(
				side === "sidebar"
					? AppShellEvents.ResizedSidebar({ width: settled })
					: AppShellEvents.ResizedPanel({ width: settled }),
			)
		},
		ClickedClosePanel: ($) => $.emit(AppShellEvents.RequestedClosePanel()),
	},
	view: (h, model) => {
		const label = h.props.label ?? "Sidebar"
		const sidebarId = h.id("sidebar")
		const shown = model.narrow ? model.drawer : !model.collapsed
		const toggleLabel = shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`
		const resizer = (side: "sidebar" | "panel", value: number, name: string, controls: string) =>
			h.div
				.attrs({
					role: "separator",
					tabindex: "0",
					"aria-orientation": "vertical",
					"aria-label": `Resize ${name}`,
					"aria-controls": controls,
					"aria-valuenow": String(value),
					"aria-valuemin": String(LIMITS[side].min),
					"aria-valuemax": String(LIMITS[side].max),
					...sx(styles.resizer, side === "sidebar" ? styles.resizerEnd : styles.resizerStart),
				})
				.on(
					"keydown",
					({ key }) =>
						["ArrowLeft", "ArrowRight", "Home", "End", "Enter"].includes(key)
							? ShellMessage.PressedResizerKey({ side, key })
							: undefined,
					{ preventDefault: true },
				)
				.onMount(Drag({ side }))
		const toggle = () =>
			h.button
				.attrs({
					type: "button",
					"aria-label": toggleLabel,
					title: `${toggleLabel} (Ctrl+\\)`,
					"aria-controls": sidebarId,
					"aria-expanded": String(shown),
					...sx(styles.toggle),
				})
				.on("click", ShellMessage.RequestedToggleSidebar())
				.children(SidebarIcon(h))
		const panelId = h.id("panel")
		return h.div
			.attrs({ "data-shell-frame": "true", ...sx(styles.frame) })
			.onMount(Frame({ sidebar: model.sidebar, panel: model.panel }))
			.children(
				h.div.attrs(sx(styles.inner)).children(
					h.div.attrs(sx(styles.rail, model.collapsed && styles.railShown)).children(toggle()),
					h.div
						.attrs({
							id: sidebarId,
							"aria-label": label,
							...sx(styles.sidebar, model.collapsed && styles.sidebarCollapsed, stylex.defaultMarker()),
						})
						.popover("auto", model.narrow && model.drawer)
						.on("toggle", ({ open }) => ShellMessage.ToggledDrawer({ open }))
						.onMount(CloseOnLink({}))
						.children(
							h.div.attrs(sx(styles.sidebarHeader)).children(
								h.div.attrs(sx(styles.sidebarHeaderContent)).children(h.slots.sidebarHeader),
								toggle(),
							),
							h.div.attrs(sx(styles.sidebarBody)).children(h.slots.sidebar),
							!model.collapsed && resizer("sidebar", model.sidebar, label.toLowerCase(), sidebarId),
						),
					h.main
						.attrs(sx(styles.main))
						.children(h.slots.banner, h.div.attrs(sx(styles.mainBody)).children(h.slots.main)),
					h.props.panelOpen === true &&
						h.aside.attrs({ id: panelId, "aria-label": h.props.panelLabel ?? "Panel", ...sx(styles.panel) }).children(
							resizer("panel", model.panel, (h.props.panelLabel ?? "panel").toLowerCase(), panelId),
							h.props.panelHeader !== false &&
								h.div.attrs(sx(styles.panelHeader)).children(
								h.button
									.attrs({
										type: "button",
										"aria-label": `Close ${(h.props.panelLabel ?? "panel").toLowerCase()}`,
										...sx(styles.toggle),
									})
									.on("click", ShellMessage.ClickedClosePanel())
									.children(CloseIcon(h)),
							),
							h.div.attrs(sx(styles.panelBody)).children(h.slots.panel),
						),
				),
			)
	},
})

type AppShellEvent = typeof AppShellEvents.Type

/** What the shell tells its parent: one handler per event, or one function for all of them. */
export type AppShellOnEmit<M> =
	| { readonly [T in AppShellEvent["_tag"]]: (event: Extract<AppShellEvent, { readonly _tag: T }>) => M | undefined }
	| ((event: AppShellEvent) => M | undefined)

/** What a slot takes: anything `h.div.children` takes, components that need services included. */
export type AppShellSlot<M> = View.Input<M, unknown>

/** What a parent passes the shell. */
export interface AppShellOptions<M, S extends AppShellSlots<M> = AppShellSlots<M>> {
	readonly key?: string
	readonly props: AppShellProps
	readonly onEmit: AppShellOnEmit<M>
	readonly slots: S
}

export interface AppShellSlots<M> {
	/** Content beside the built-in sidebar visibility button. */
	readonly sidebarHeader?: AppShellSlot<M>
	readonly sidebar?: AppShellSlot<M>
	readonly main?: AppShellSlot<M>
	readonly panel?: AppShellSlot<M>
	readonly banner?: AppShellSlot<M>
}

/**
 * The app shell in a parent's view. Slots take what `h.div.children` takes: a union of routed pages
 * (`route._tag === "Team" ? TeamPage(...) : IssuePage(...)`, or a router's `match`), and pages that
 * need services, which surface in the parent's requirements as they would under a div. (Effect UI
 * infers a component's slots as one object, and a union of differently typed children inside one
 * slot can make that inference fail; this signature checks each slot on its own.)
 */
export const AppShell = <M, const S extends AppShellSlots<M>>(
	h: Html.H<M>,
	options: AppShellOptions<M, S>,
): View.Child<M, View.Requirements<S[keyof S]>> => mountShell(h, options)

// The one place the slots' types are let go: the component checks them as one inferred object, the
// signature above checks each on its own, so the runtime value is the same.
// oxlint-disable-next-line typescript/no-explicit-any -- see above
const mountShell: (h: Html.H<any>, options: AppShellOptions<any>) => any = AppShellComponent as any
