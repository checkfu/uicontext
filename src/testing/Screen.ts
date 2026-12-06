// Screen: page objects for an app's tests in a browser. Find the kit's pieces the way a person
// does, by role and name, and work them the way a person does: click, type, pick.
//
//   const ui = screen(root, { user: userEvent })
//   await ui.tabs("Inbox").select("Other")
//   await ui.table("Tickets").row("#4820").click()
//   await ui.dialog("Merge #4744 into another ticket").searchList("Find a ticket").pick("#4819")
//   await ui.button("Merge into #4819").click()
//
// Every lookup waits for what it names, up to `timeout`, and fails saying what it found instead.
// Names match whole ("Other"), or as the start of a name with a count after it ("Other 2"), or by a
// RegExp. Rows and options match on any text inside them.
//
// `user` is how it clicks and types: the test runner's user events (`userEvent` from vitest/browser),
// or, left out, plain DOM events.

/** How the screen presses and types. Vitest's `userEvent` is one. */
export interface ScreenUser {
	readonly click: (element: Element) => Promise<unknown>
	readonly fill: (element: Element, text: string) => Promise<unknown>
	readonly keyboard: (keys: string) => Promise<unknown>
}

export interface ScreenOptions {
	readonly user?: ScreenUser | undefined
	/** how long a lookup waits, in ms; 5000 by default */
	readonly timeout?: number | undefined
}

export type Name = string | RegExp

const squash = (text: string) => text.replace(/\s+/gu, " ").trim()

/** What a screen reader calls `element`, roughly: its labels, else its text outside aria-hidden parts. */
export const accessibleName = (element: Element): string => {
	const byIds = element.getAttribute("aria-labelledby")
	if (byIds !== null) {
		const doc = element.ownerDocument
		return squash(byIds.split(/\s+/u).map((id) => (doc.getElementById(id) === null ? "" : spoken(doc.getElementById(id)!))).join(" "))
	}
	const label = element.getAttribute("aria-label")
	if (label !== null) return squash(label)
	if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
		const labels = element.labels === null ? [] : [...element.labels]
		if (labels.length > 0) return squash(labels.map((l) => spoken(l, element)).join(" "))
		const placeholder = element.getAttribute("placeholder")
		if (placeholder !== null) return squash(placeholder)
		return squash(element.getAttribute("title") ?? "")
	}
	if (element.matches("dialog, [role=dialog], [role=alertdialog], section, [role=region], table, [role=table], [role=grid], [role=treegrid]")) {
		const heading = element.querySelector("h1, h2, h3, h4, caption")
		return heading === null ? "" : spoken(heading)
	}
	return spoken(element)
}

const spoken = (element: Element, skip?: Element): string => {
	const words = (node: Node): string =>
		node === skip ? "" : node instanceof Element
			? node.getAttribute("aria-hidden") === "true" || node.tagName === "STYLE" || node.tagName === "SCRIPT" ? "" : Array.from(node.childNodes, words).join(" ")
			: node.textContent ?? ""
	return squash(words(element))
}

/** `name` names `element`: whole, whole with a count after it ("Other 2"), or by a RegExp. */
export const named = (element: Element, name: Name) => {
	const actual = accessibleName(element)
	if (typeof name !== "string") return name.test(actual)
	const wanted = squash(name)
	return actual === wanted || (actual.startsWith(`${wanted} `) && /^[\d,.]+$/u.test(actual.slice(wanted.length + 1)))
}

const holds = (element: Element, text: Name) =>
	typeof text === "string" ? squash(element.textContent ?? "").includes(squash(text)) : text.test(squash(element.textContent ?? ""))

const visible = (element: Element) =>
	!(element instanceof HTMLElement) || (!element.hidden && element.closest("[hidden], [inert]") === null && element.getClientRects().length > 0)

/** Plain DOM events, for a page without a test runner's user events. */
export const domUser: ScreenUser = {
	click: async (element) => {
		const options = { bubbles: true, cancelable: true, composed: true }
		element.dispatchEvent(new PointerEvent("pointerdown", options))
		element.dispatchEvent(new MouseEvent("mousedown", options))
		if (element instanceof HTMLElement) element.focus()
		element.dispatchEvent(new PointerEvent("pointerup", options))
		element.dispatchEvent(new MouseEvent("mouseup", options))
		if (element instanceof HTMLElement) element.click()
	},
	fill: async (element, text) => {
		if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) throw new Error("Only a text field can be filled.")
		element.focus()
		const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")?.set
		setter?.call(element, text)
		element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }))
		element.dispatchEvent(new Event("change", { bubbles: true }))
	},
	keyboard: async (keys) => {
		// "{Enter}" or "{ArrowDown}" presses one key; anything else types its letters
		const presses = keys.match(/\{[^}]+\}|./gu) ?? []
		for (const press of presses) {
			const key = press.startsWith("{") ? press.slice(1, -1) : press
			const target = document.activeElement ?? document.body
			target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
			target.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true, cancelable: true }))
		}
	},
}

export interface Clickable {
	readonly element: () => Promise<HTMLElement>
	readonly click: () => Promise<void>
}

export interface Field {
	readonly element: () => Promise<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
	readonly fill: (text: string) => Promise<void>
	readonly value: () => Promise<string>
}

export interface Toggle extends Clickable {
	readonly checked: () => Promise<boolean>
	/** clicks it unless it's already `on` */
	readonly set: (on: boolean) => Promise<void>
}

export interface Tabs {
	readonly element: () => Promise<HTMLElement>
	/** every tab's name, counts included: ["Important 4", "Other 2"] */
	readonly names: () => Promise<ReadonlyArray<string>>
	/** the selected tab's name */
	readonly selected: () => Promise<string>
	readonly select: (name: Name) => Promise<void>
}

export interface Cell extends Clickable {
	readonly text: () => Promise<string>
}

export interface Row extends Clickable {
	readonly text: () => Promise<string>
	/** the cell under the column with this header */
	readonly cell: (column: Name) => Cell
	/** a button inside the row: "Replay", "More actions" */
	readonly button: (name: Name) => Clickable
	/** the row's own checkbox */
	readonly checkbox: () => Toggle
}

export interface Table {
	readonly element: () => Promise<HTMLElement>
	readonly columns: () => Promise<ReadonlyArray<string>>
	/** each body row's text */
	readonly rows: () => Promise<ReadonlyArray<string>>
	/** the first body row holding this text */
	readonly row: (text: Name) => Row
}

export interface SearchList {
	readonly element: () => Promise<HTMLInputElement>
	readonly search: (text: string) => Promise<void>
	/** each option's text */
	readonly options: () => Promise<ReadonlyArray<string>>
	/** clicks the first option holding this text */
	readonly pick: (text: Name) => Promise<void>
}

export interface Menu {
	readonly items: () => Promise<ReadonlyArray<string>>
	readonly pick: (name: Name) => Promise<void>
}

export interface Screen {
	readonly root: ParentNode
	/** waits until the screen's text holds this */
	readonly waitForText: (text: Name) => Promise<void>
	readonly text: () => string
	readonly button: (name: Name) => Clickable
	readonly link: (name: Name) => Clickable
	/** a text field, text area or select, by its label, aria-label or placeholder */
	readonly field: (label: Name) => Field
	/** a checkbox or a switch */
	readonly checkbox: (name: Name) => Toggle
	readonly tabs: (label: Name) => Tabs
	/** a table, a grid or a tree grid, by its label or caption */
	readonly table: (label: Name) => Table
	/** the kit's SearchList, or any combobox over a listbox, by its label */
	readonly searchList: (label: Name) => SearchList
	/** the open menu, wherever it renders */
	readonly menu: () => Menu
	/** the open dialog with this title, as a screen of its own */
	readonly dialog: (title?: Name) => Screen & { readonly close: () => Promise<void> }
	/** a region, section or landmark by its label, as a screen of its own */
	readonly region: (label: Name) => Screen
	/** the toasts' text, newest last */
	readonly toasts: () => Promise<ReadonlyArray<string>>
	/** presses keys on whatever has focus: "{Escape}", "{Meta>}k{/Meta}" */
	readonly keyboard: (keys: string) => Promise<void>
}

/** Page objects over `root` (the document by default). */
export const screen = (root: ParentNode = document, options: ScreenOptions = {}): Screen => {
	const user = options.user ?? domUser
	const timeout = options.timeout ?? 5000

	const waitFor = async <A>(find: () => A | undefined, what: () => string): Promise<A> => {
		const start = Date.now()
		for (;;) {
			const found = find()
			if (found !== undefined) return found
			if (Date.now() - start > timeout) throw new Error(what())
			await new Promise((resolve) => setTimeout(resolve, 25))
		}
	}
	const all = <E extends Element>(selector: string, within: ParentNode = root) => [...within.querySelectorAll<E>(selector)].filter(visible)
	const names = (elements: ReadonlyArray<Element>) => elements.map(accessibleName).filter((n) => n !== "")
	const byName = <E extends Element>(selector: string, name: Name, kind: string, within: () => ParentNode = () => root) =>
		() => waitFor(
			() => all<E>(selector, within()).find((e) => named(e, name)),
			() => `No ${kind} named ${String(name)}. Found: ${names(all(selector, within())).join(", ") || "none"}.`,
		)
	const clickable = (find: () => Promise<HTMLElement>): Clickable => ({
		element: find,
		click: async () => void (await user.click(await find())),
	})
	const toggle = (find: () => Promise<HTMLElement>): Toggle => {
		const checked = async () => {
			const element = await find()
			return element instanceof HTMLInputElement ? element.checked : element.getAttribute("aria-checked") === "true"
		}
		return {
			...clickable(find),
			checked,
			set: async (on) => {
				if ((await checked()) !== on) await user.click(await find())
			},
		}
	}

	const tableOf = (find: () => Promise<HTMLElement>, kind: string): Table => {
		const bodyRows = (table: Element) =>
			[...table.querySelectorAll<HTMLElement>("tr, [role=row]")].filter((r) => r.closest("table, [role=table], [role=grid], [role=treegrid]") === table && r.querySelector("td, [role=cell], [role=gridcell], th[scope=row], [role=rowheader]") !== null && visible(r))
		const headers = (table: Element) => [...table.querySelectorAll("th[scope=col], thead th, [role=columnheader]")].filter((th) => th.closest("table, [role=table], [role=grid], [role=treegrid]") === table)
		const cells = (row: Element) => [...row.children].filter((c) => c.matches("td, th, [role=cell], [role=gridcell], [role=rowheader]"))
		return {
			element: find,
			columns: async () => headers(await find()).map(accessibleName),
			rows: async () => bodyRows(await find()).map((r) => squash(r.textContent ?? "")),
			row: (text) => {
				const findRow = async () => {
					const table = await find()
					return waitFor(
						() => bodyRows(table).find((r) => holds(r, text)),
						() => `No row in ${kind} holds ${String(text)}. Rows: ${bodyRows(table).slice(0, 8).map((r) => squash(r.textContent ?? "").slice(0, 40)).join(" | ") || "none"}.`,
					)
				}
				// a row's click lands where a person would click it: its first link or button, else its name cell
				const target = async () => {
					const row = await findRow()
					return row.querySelector<HTMLElement>("a[href], button:not([aria-label]), th[scope=row], [role=rowheader]") ?? cells(row)[0] as HTMLElement ?? row
				}
				return {
					element: findRow,
					click: async () => void (await user.click(await target())),
					text: async () => squash((await findRow()).textContent ?? ""),
					cell: (column) => {
						const findCell = async () => {
							const table = await find()
							const at = headers(table).findIndex((th) => named(th, column))
							if (at < 0) throw new Error(`No column named ${String(column)}. Columns: ${names(headers(table)).join(", ")}.`)
							const cell = cells(await findRow())[at]
							if (cell === undefined) throw new Error(`The row has no cell under ${String(column)}.`)
							return cell as HTMLElement
						}
						return { ...clickable(findCell), text: async () => accessibleName(await findCell()) || squash((await findCell()).textContent ?? "") }
					},
					button: (name) => clickable(async () => {
						const row = await findRow()
						return waitFor(
							() => all<HTMLElement>("button, [role=button], a[href]", row).find((b) => named(b, name)),
							() => `No button named ${String(name)} in the row. Found: ${names(all("button, [role=button], a[href]", row)).join(", ") || "none"}.`,
						)
					}),
					checkbox: () => toggle(async () => {
						const row = await findRow()
						const found = row.querySelector<HTMLElement>("input[type=checkbox], [role=checkbox]")
						if (found === null) throw new Error("The row has no checkbox.")
						return found
					}),
				}
			},
		}
	}

	const self: Screen = {
		root,
		text: () => squash((root instanceof Document ? root.body : root as Element).textContent ?? ""),
		waitForText: async (text) =>
			void (await waitFor(() => (holds(root instanceof Document ? root.body : root as Element, text) ? true : undefined), () => `The screen never said ${String(text)}.`)),
		button: (name) => clickable(byName("button, [role=button], input[type=submit], input[type=button]", name, "button")),
		link: (name) => clickable(byName("a[href], [role=link]", name, "link")),
		field: (label) => {
			const find = byName<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input:not([type=checkbox]):not([type=radio]):not([type=hidden]), textarea, select", label, "field")
			return {
				element: find,
				fill: async (text) => {
					const element = await find()
					if (element instanceof HTMLSelectElement) {
						element.value = [...element.options].find((o) => o.text === text || o.value === text)?.value ?? text
						element.dispatchEvent(new Event("change", { bubbles: true }))
					} else await user.fill(element, text)
				},
				value: async () => (await find()).value,
			}
		},
		checkbox: (name) => toggle(byName("input[type=checkbox], [role=checkbox], [role=switch]", name, "checkbox")),
		tabs: (label) => {
			const find = byName<HTMLElement>("[role=tablist]", label, "tab list")
			const tabs = async () => all<HTMLElement>("[role=tab]", await find())
			return {
				element: find,
				names: async () => (await tabs()).map(accessibleName),
				selected: async () => accessibleName((await tabs()).find((t) => t.getAttribute("aria-selected") === "true") ?? document.body),
				select: async (name) => {
					const list = await find()
					const tab = await waitFor(
						() => all<HTMLElement>("[role=tab]", list).find((t) => named(t, name)),
						() => `No tab named ${String(name)}. Tabs: ${names(all("[role=tab]", list)).join(", ")}.`,
					)
					await user.click(tab)
					await waitFor(() => (tab.getAttribute("aria-selected") === "true" || !tab.isConnected ? true : undefined), () => `The ${String(name)} tab never became selected.`)
				},
			}
		},
		table: (label) => tableOf(byName("table, [role=table], [role=grid], [role=treegrid]", label, "table"), `the ${String(label)} table`),
		searchList: (label) => {
			const find = byName<HTMLInputElement>("input[role=combobox], [role=combobox] input", label, "search list")
			const list = async () => {
				const input = await find()
				const id = input.getAttribute("aria-controls")
				const byId = id === null ? null : input.ownerDocument.getElementById(id)
				return byId ?? input.closest("[role=dialog], form, section, div")?.querySelector<HTMLElement>("[role=listbox]") ?? input.ownerDocument.body
			}
			const options = async () => all<HTMLElement>("[role=option]", await list())
			return {
				element: find,
				search: async (text) => void (await user.fill(await find(), text)),
				options: async () => (await options()).map((o) => squash(o.textContent ?? "")),
				pick: async (text) => {
					const listbox = await list()
					const option = await waitFor(
						() => all<HTMLElement>("[role=option]", listbox).find((o) => holds(o, text) && o.getAttribute("aria-disabled") !== "true"),
						() => `No option holds ${String(text)}. Options: ${all("[role=option]", listbox).slice(0, 8).map((o) => squash(o.textContent ?? "")).join(" | ") || "none"}.`,
					)
					await user.click(option)
				},
			}
		},
		menu: () => {
			const items = () => all<HTMLElement>("[role=menu] [role=menuitem], [role=menu] [role=menuitemradio], [role=menu] [role=menuitemcheckbox], [role=menu] [role=option]", document)
			return {
				items: async () => (await waitFor(() => (items().length > 0 ? items() : undefined), () => "No menu is open.")).map(accessibleName),
				pick: async (name) => {
					const item = await waitFor(() => items().find((i) => named(i, name)), () => `No menu item named ${String(name)}. Items: ${names(items()).join(", ") || "none"}.`)
					await user.click(item)
				},
			}
		},
		dialog: (title) => {
			const selector = "dialog[open], [role=dialog], [role=alertdialog]"
			const current = () => all<HTMLElement>(selector, document).find((d) => title === undefined || named(d, title))
			const inner = screen(lazyRoot(current), options)
			return { ...inner, close: async () => {
				await waitFor(current, () => `No open dialog${title === undefined ? "" : ` named ${String(title)}`}. Open: ${names(all(selector, document)).join(", ") || "none"}.`)
				await user.keyboard("{Escape}")
			} }
		},
		region: (label) => screen(lazyRoot(() => all<HTMLElement>("section, [role=region], nav, aside, main, form, [role=group], [role=toolbar]").find((e) => named(e, label))), options),
		toasts: async () => all<HTMLElement>("[aria-label=Notifications] li, [role=status][data-toast], [data-toast]", document).map((t) => squash(t.textContent ?? "")),
		keyboard: async (keys) => void (await user.keyboard(keys)),
	}
	return self
}

/**
 * A root looked up each time it's read, so `ui.dialog("…")` can be named before the dialog opens.
 * Until it's there it holds nothing, and the lookups inside wait for it.
 */
const lazyRoot = (current: () => HTMLElement | undefined): ParentNode => {
	const target = () => current() ?? document.createElement("div")
	return new Proxy({} as ParentNode, {
		get: (_, key) => {
			const element = target()
			const value = Reflect.get(element, key)
			return typeof value === "function" ? value.bind(element) : value
		},
	})
}
