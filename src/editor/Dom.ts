// The DOM's own small helpers, which every other module under `editor/` starts from: an element made
// with its class, and whether a node is an element or a text node. `EditorMount.ts` and the modules
// beside this one use them.

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string) => {
	const node = document.createElement(tag)
	if (className !== undefined && className !== "") node.className = className
	return node
}

export const isElement = (node: Node): node is HTMLElement => node.nodeType === 1
export const isText = (node: Node): node is Text => node.nodeType === 3
