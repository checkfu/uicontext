// The phone preview's animation driver: React Native's NativeAnimatedModule, run in the page. The
// kit's Animation hands it a graph of nodes (values, interpolations, sums, styles) bound to views,
// and animations to run on the values; scroll views drive values through their offsets. Without
// it, the preview showed every animated style at rest, so a large title that fades in as a list
// scrolls never did. Animations run on the page's frames; a reader who asks for less motion gets
// each one's end at once.

/** What the driver draws through: a view's animated styles, as CSS, or none to give them back. */
export interface AnimatedViews {
	readonly style: (tag: number, css: Readonly<Record<string, string>> | undefined) => void
}

type Config = Readonly<Record<string, unknown>>

interface Node {
	readonly config: Config
	value: number
	offset: number
	/** the nodes it reads, in connection order */
	readonly parents: Array<number>
	/** a diffclamp's last input and output */
	last?: { input: number; output: number } | undefined
}

interface Running {
	readonly tag: number
	readonly frame: (now: number) => boolean
	readonly end: ((result: { readonly finished: boolean; readonly value?: number }) => void) | undefined
}

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches

const interpolate = (x: number, at: ReadonlyArray<number>, to: ReadonlyArray<number>, left: unknown, right: unknown) => {
	const last = at.length - 1
	if (x < at[0]! && left === "identity") return x
	if (x > at[last]! && right === "identity") return x
	let k = 1
	while (k < last && x > at[k]!) k++
	const a = at[k - 1]!
	const b = at[k]!
	if (a === b) return x <= a ? to[k - 1]! : to[k]!
	let t = (x - a) / (b - a)
	if ((t < 0 && left === "clamp") || (t > 1 && right === "clamp")) t = Math.min(Math.max(t, 0), 1)
	return to[k - 1]! + t * (to[k]! - to[k - 1]!)
}

const unit = (property: string, value: number) =>
	property.startsWith("translate") ? `${value}px` : property.startsWith("rotate") || property.startsWith("skew") ? `${value}rad` : `${value}`

export const makeAnimatedModule = (views: AnimatedViews, emit: (event: string, payload: unknown) => void) => {
	const nodes = new Map<number, Node>()
	/** props node -> the views it drives */
	const bound = new Map<number, Set<number>>()
	/** view -> the scroll events that drive values: [path, value tag] */
	const events = new Map<number, Array<{ readonly path: ReadonlyArray<string>; readonly tag: number }>>()
	const running = new Map<number, Running>()
	const listened = new Map<number, number | undefined>()
	let batching = false
	let dirty = false
	let ticking = false

	const node = (tag: number) => nodes.get(tag)

	const evaluate = (tag: number, seen: Map<number, number>): number => {
		const known = seen.get(tag)
		if (known !== undefined) return known
		const n = node(tag)
		if (n === undefined) return 0
		const c = n.config
		let out: number
		switch (c["type"]) {
			case "value":
				out = n.value + n.offset
				break
			case "interpolation":
				out = interpolate(evaluate(n.parents[0] ?? -1, seen), c["inputRange"] as Array<number>, c["outputRange"] as Array<number>, c["extrapolateLeft"], c["extrapolateRight"])
				break
			case "addition":
			case "multiplication": {
				const inputs = (c["input"] as Array<number>).map((t) => evaluate(t, seen))
				out = c["type"] === "addition" ? inputs.reduce((a, b) => a + b, 0) : inputs.reduce((a, b) => a * b, 1)
				break
			}
			case "diffclamp": {
				const input = evaluate(c["input"] as number, seen)
				const min = c["min"] as number
				const max = c["max"] as number
				const last = n.last ?? { input, output: Math.min(Math.max(input, min), max) }
				const output = Math.min(Math.max(last.output + (input - last.input), min), max)
				n.last = { input, output }
				out = output
				break
			}
			default:
				out = 0
		}
		seen.set(tag, out)
		return out
	}

	// a props node's styles, as CSS for its views
	const cssOf = (propsTag: number, seen: Map<number, number>): Record<string, string> => {
		const props = node(propsTag)
		const styleTag = (props?.config["props"] as { readonly style?: number } | undefined)?.style
		const style = styleTag === undefined ? undefined : node(styleTag)?.config["style"] as Record<string, number> | undefined
		const css: Record<string, string> = {}
		for (const [key, tag] of Object.entries(style ?? {})) {
			const n = node(tag)
			if (n?.config["type"] === "transform") {
				const parts = (n.config["transforms"] as Array<{ readonly type: string; readonly property: string; readonly nodeTag?: number; readonly value?: number }>).map((t) =>
					`${t.property}(${unit(t.property, t.type === "animated" ? evaluate(t.nodeTag!, seen) : (t.value ?? 0))})`)
				css["transform"] = parts.join(" ")
			} else if (key === "opacity") css["opacity"] = String(evaluate(tag, seen))
		}
		return css
	}

	const draw = () => {
		if (batching) {
			dirty = true
			return
		}
		dirty = false
		const seen = new Map<number, number>()
		for (const [propsTag, viewTags] of bound) {
			const css = cssOf(propsTag, seen)
			for (const view of viewTags) views.style(view, css)
		}
		for (const [tag, was] of listened) {
			const value = evaluate(tag, seen)
			if (value !== was) {
				listened.set(tag, value)
				emit("onAnimatedValueUpdate", { tag, value })
			}
		}
	}

	const tick = (now: number) => {
		for (const [id, run] of running) {
			if (run.frame(now)) continue
			running.delete(id)
			run.end?.({ finished: true, value: node(run.tag)?.value ?? 0 })
		}
		draw()
		if (running.size > 0) requestAnimationFrame(tick)
		else ticking = false
	}
	const loop = () => {
		if (ticking) return
		ticking = true
		requestAnimationFrame(tick)
	}

	const stop = (id: number, finished: boolean) => {
		const run = running.get(id)
		if (run === undefined) return
		running.delete(id)
		run.end?.({ finished, value: node(run.tag)?.value ?? 0 })
	}

	// one animation's steps: whether it goes on after `now`
	const animation = (n: Node, config: Config): ((now: number) => boolean) => {
		const from = n.value
		const to = typeof config["toValue"] === "number" ? (config["toValue"] as number) : from
		let start: number | undefined
		switch (config["type"]) {
			case "frames": {
				const frames = config["frames"] as Array<number>
				return (now) => {
					start ??= now
					const at = Math.floor((now - start) / (1000 / 60))
					if (at >= frames.length - 1) {
						n.value = to
						return false
					}
					n.value = from + (to - from) * frames[at]!
					return true
				}
			}
			case "spring": {
				const k = config["stiffness"] as number
				const c = config["damping"] as number
				const m = config["mass"] as number
				const v0 = -(config["initialVelocity"] as number ?? 0)
				const x0 = to - from
				const zeta = c / (2 * Math.sqrt(k * m))
				const omega0 = Math.sqrt(k / m)
				const omega1 = omega0 * Math.sqrt(Math.max(0, 1 - zeta * zeta))
				const position = (t: number) => {
					if (zeta < 1) {
						const envelope = Math.exp(-zeta * omega0 * t)
						return to - envelope * (((v0 + zeta * omega0 * x0) / omega1) * Math.sin(omega1 * t) + x0 * Math.cos(omega1 * t))
					}
					return to - Math.exp(-omega0 * t) * (x0 + (v0 + omega0 * x0) * t)
				}
				const rest = (config["restDisplacementThreshold"] as number | undefined) ?? 0.001
				const speed = (config["restSpeedThreshold"] as number | undefined) ?? 0.001
				const clamped = config["overshootClamping"] === true
				return (now) => {
					start ??= now
					const t = (now - start) / 1000
					const x = position(t)
					const v = (position(t + 0.001) - x) / 0.001
					const over = clamped && (to - from) * (x - to) > 0
					if (over || (Math.abs(v) < speed && Math.abs(to - x) < rest) || t > 10) {
						n.value = to
						return false
					}
					n.value = x
					return true
				}
			}
			case "decay": {
				const velocity = config["velocity"] as number
				const deceleration = config["deceleration"] as number
				let last = from
				return (now) => {
					start ??= now
					const t = now - start
					const x = from + (velocity / (1 - deceleration)) * (1 - Math.exp(-(1 - deceleration) * t))
					const moved = Math.abs(x - last)
					last = x
					n.value = x
					return t < 50 || moved >= 0.1
				}
			}
			default:
				return () => {
					n.value = to
					return false
				}
		}
	}

	const forget = (tag: number) => {
		for (const [id, run] of running) if (run.tag === tag) stop(id, false)
	}

	return {
		module: {
			createAnimatedNode: (tag: number, config: Config) => {
				nodes.set(tag, { config, value: typeof config["value"] === "number" ? (config["value"] as number) : 0, offset: typeof config["offset"] === "number" ? (config["offset"] as number) : 0, parents: [] })
			},
			connectAnimatedNodes: (parent: number, child: number) => {
				node(child)?.parents.push(parent)
				draw()
			},
			disconnectAnimatedNodes: (parent: number, child: number) => {
				const parents = node(child)?.parents
				const at = parents?.indexOf(parent) ?? -1
				if (at >= 0) parents!.splice(at, 1)
			},
			connectAnimatedNodeToView: (tag: number, view: number) => {
				let set = bound.get(tag)
				if (set === undefined) bound.set(tag, (set = new Set()))
				set.add(view)
				draw()
			},
			disconnectAnimatedNodeFromView: (tag: number, view: number) => {
				bound.get(tag)?.delete(view)
				if (bound.get(tag)?.size === 0) bound.delete(tag)
				// the view shows its own styles again
				views.style(view, undefined)
			},
			dropAnimatedNode: (tag: number) => {
				forget(tag)
				nodes.delete(tag)
				bound.delete(tag)
				listened.delete(tag)
			},
			startAnimatingNode: (id: number, tag: number, config: Config, end?: (result: { readonly finished: boolean }) => void) => {
				const n = node(tag)
				if (n === undefined) return
				forget(tag)
				const frame = animation(n, config)
				if (reduced()) {
					// the first frame starts the clock at 0; the next ones are past any end
					frame(0)
					while (frame(Number.MAX_SAFE_INTEGER)) {}
					draw()
					end?.({ finished: true })
					return
				}
				running.set(id, { tag, frame, end })
				loop()
			},
			stopAnimation: (id: number) => {
				stop(id, false)
				draw()
			},
			setAnimatedNodeValue: (tag: number, value: number) => {
				const n = node(tag)
				if (n === undefined) return
				forget(tag)
				n.value = value
				draw()
			},
			setAnimatedNodeOffset: (tag: number, offset: number) => {
				const n = node(tag)
				if (n === undefined) return
				n.offset = offset
				draw()
			},
			flattenAnimatedNodeOffset: (tag: number) => {
				const n = node(tag)
				if (n === undefined) return
				n.value += n.offset
				n.offset = 0
			},
			extractAnimatedNodeOffset: (tag: number) => {
				const n = node(tag)
				if (n === undefined) return
				n.offset += n.value
				n.value = 0
			},
			startListeningToAnimatedNodeValue: (tag: number) => {
				listened.set(tag, undefined)
				draw()
			},
			stopListeningToAnimatedNodeValue: (tag: number) => {
				listened.delete(tag)
			},
			addListener: () => {},
			removeListeners: () => {},
			addAnimatedEventToView: (view: number, event: string, mapping: { readonly nativeEventPath: ReadonlyArray<string>; readonly animatedValueTag: number }) => {
				if (event !== "onScroll" && event !== "topScroll") return
				const list = events.get(view) ?? []
				list.push({ path: mapping.nativeEventPath, tag: mapping.animatedValueTag })
				events.set(view, list)
			},
			removeAnimatedEventFromView: (view: number, _event: string, tag: number) => {
				const list = events.get(view)?.filter((e) => e.tag !== tag)
				if (list === undefined || list.length === 0) events.delete(view)
				else events.set(view, list)
			},
			startOperationBatch: () => {
				batching = true
			},
			finishOperationBatch: () => {
				batching = false
				if (dirty) draw()
			},
		},
		/** A scroll view scrolled: the values its offsets drive follow, in the same frame. */
		scrolled: (view: number, payload: Readonly<Record<string, unknown>>) => {
			const list = events.get(view)
			if (list === undefined) return
			for (const { path, tag } of list) {
				const value = path.reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], payload)
				const n = node(tag)
				if (n !== undefined && typeof value === "number") n.value = value
			}
			draw()
		},
	}
}
