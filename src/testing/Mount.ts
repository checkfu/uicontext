import type { Component, View } from "effect/ui"
import { BrowserHost } from "effect/ui/html"
import { Effect, Fiber, Layer } from "effect"
import { screen, type Screen, type ScreenOptions } from "./Screen.ts"

// mount: puts a component on the test's page with Effect UI's browser host, and hands back its root
// and a screen over the whole page (dialogs, menus and toasts render outside the root).
//
//   const app = mount(PlantsPage, {}, { layer: agents.layer, user: userEvent })
//   await app.ui.table("Plants").row("Lavender").click()
//   afterEach(() => app.unmount())

export interface Mounted {
	/** the element the component renders into */
	readonly root: HTMLElement
	/** page objects over the whole page */
	readonly ui: Screen
	/** stops the component and removes its root */
	readonly unmount: () => Promise<void>
}

export interface MountOptions<Out = never> extends ScreenOptions {
	/** services the component needs from outside, such as `testAgents().layer` or a fake API */
	readonly layer?: Layer.Layer<Out, never, never> | undefined
	/** the root's size in CSS pixels; 1024 × 768 by default */
	readonly width?: number | undefined
	readonly height?: number | undefined
}

/** Mounts `component` with `props` in a fresh element of the page. */
export const mount = <Name extends string, Props, Model, Msg, Events, R, V extends View.Elements, RP = never, Out = never>(
	component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> & BrowserHost.HtmlRoot<V>,
	props: Component.PropsInput<Props, never, RP>,
	options: MountOptions<Out> = {},
): Mounted => {
	const root = document.createElement("div")
	root.style.setProperty("inline-size", `${options.width ?? 1024}px`)
	root.style.setProperty("block-size", `${options.height ?? 768}px`)
	document.body.append(root)
	const mounted = BrowserHost.mount(component, props, root) as Layer.Layer<never, never, any>
	const app = (options.layer === undefined ? mounted : Layer.provide(mounted, options.layer as Layer.Layer<any>)) as Layer.Layer<never>
	const fiber = Effect.runFork(Layer.launch(app))
	return {
		root,
		ui: screen(document, options),
		unmount: async () => {
			await Effect.runPromise(Fiber.interrupt(fiber))
			root.remove()
		},
	}
}
