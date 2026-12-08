import type { Customer } from "./Store.ts"

// Finding and ordering the shop's customers, with no host.

export const customerSorts = [["spent", "Most spent"], ["orders", "Most orders"], ["recent", "Ordered recently"], ["name", "Name"]] as const

/** Every word of `q` is in the name, email or city. */
export const matchesCustomer = (c: Customer, q: string) => {
	const words = q.toLowerCase().split(/\s+/u).filter(Boolean)
	const text = `${c.name} ${c.email} ${c.city}`.toLowerCase()
	return words.every((w) => text.includes(w))
}

/** By spend, orders, the newest order or name; ties in orders go to the bigger spender. */
export const sortCustomers = (customers: ReadonlyArray<Customer>, sort: string) => [...customers].sort((a, b) =>
	sort === "orders" ? b.orders - a.orders || b.spent - a.spent
	: sort === "recent" ? (b.lastOrder ?? "").localeCompare(a.lastOrder ?? "")
	: sort === "name" ? a.name.localeCompare(b.name)
	: b.spent - a.spent)
