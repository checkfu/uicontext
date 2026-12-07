import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AppFrame } from "../../../native/AppFrame.ts"
import { LayoutProvider, layoutSource } from "../../../native/Layout.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { localeSource } from "../../../locale/key.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { GetFile } from "../queries/GetFile.ts"
import { DesignRoute, pageHref } from "../routes.ts"
import { DesignLive } from "../services/Design.ts"
import { SaveThread } from "./commands.ts"
import { CanvasScreen } from "./screens/Canvas.ts"

// The design file on a phone, as a viewer: pan and zoom a page, tap a layer to select it, read its
// properties, browse the layers, and read and add comments. Drawing and editing stay in the
// browser. The pages are in the drawer, and a page
// picked there takes the place of the one showing. Over the same routes, query and service as the
// browser's.

const FILE = "habit-app"

const DesignMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(DesignRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
})

const DesignModel = Schema.Struct({ stack: RouterStack.Stack(DesignRoute), now: Schema.String, drawer: Schema.Boolean })

const topOf = (stack: RouterStack.Stack<DesignRoute>) => stack[stack.length - 1]!.route

const pageOf = (route: DesignRoute, first: string): string => (route._tag === "Page" ? route.params.page : first)

const DesignShell = Native.component({
	name: "DesignShell",
	props: Schema.Struct({ stack: RouterStack.Stack(DesignRoute) }),
	model: DesignModel,
	message: DesignMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: { file: { query: GetFile, args: () => ({ id: FILE }) } },
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(DesignRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) => Option.match(DesignRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(Router.replace(DesignRoute, route).pipe(Command.asNoop)) }),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(DesignRoute, model.stack, (navigation) => DesignMessage.Navigated({ navigation })),
		clock((now) => DesignMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const file = AsyncResult.getOrElse(h.queries.file, () => undefined)
		const pages = file?.pages ?? []
		const first = pages[0]?.id ?? "cover"
		const current = pageOf(topOf(model.stack), first)
		return AppFrame(h, {
			app: { name: file?.name ?? "Design", mark: "D", href: DesignRoute.print(DesignRoute.File()) },
			sections: [{ label: "Pages", items: pages.map((p) => ({ id: p.id, label: p.name, href: pageHref(p.id), icon: "doc" })) }],
			current,
			title: pages.find((p) => p.id === current)?.name ?? "Design",
			...(file === undefined ? {} : { account: { name: file.me.name, meta: file.project } }),
			navigate: (href) => DesignMessage.Opened({ href }),
			drawer: { open: model.drawer, onOpenChange: (open) => DesignMessage.ChangedDrawer({ open }) },
			...(model.stack.length > 1 ? { back: { onPress: DesignMessage.PressedBack() } } : {}),
			main: Stack(h, {
				entries: model.stack,
				screen: (s, { route }) => {
					const page = pageOf(route, first)
					const node = route._tag === "Page" ? (route.search.node ?? null) : null
					return CanvasScreen(s, { key: `page:${page}:${node ?? ""}`, props: { file: FILE, page, node, now: model.now } })
				},
			}),
		})
	},
})

const DesignNoDeps = Native.component({
	name: "DesignToolNative",
	props: Schema.Struct({ stack: RouterStack.Stack(DesignRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => DesignShell(h, { props: { stack: h.props.stack } }) }) }),
})

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const DesignToolNative = DesignNoDeps.pipe(Component.provide(Layer.mergeAll(GetFile.layer, SaveThread.layer).pipe(Layer.provideMerge(DesignLive))))
