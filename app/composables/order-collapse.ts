import { useLocalStorage } from '@vueuse/core'
import type { Order } from '~/types/orders'

// How long an arrived order stays open on the dashboard before it folds away
// by default. A week covers checking a delivery against its packing slip and
// filing the receipt, which is the last reason anyone opens an arrived order.
const RECENT_ARRIVAL_MS = 7 * 24 * 60 * 60 * 1000

// Whether an order starts collapsed, before anyone has touched it. Open work --
// "to order" and "ordered" -- is always expanded; an arrived order only while
// it is recent. One with no arrivedAt (arrived before that column was set
// reliably) is treated as old, since nothing says it is recent.
export function collapsedByDefault(order: Order, now = Date.now()): boolean {
  if (order.status !== 'arrived') return false
  if (!order.arrivedAt) return true
  return now - new Date(order.arrivedAt).getTime() > RECENT_ARRIVAL_MS
}

// An explicit choice is keyed by id *and* status, so it only holds for the
// stage it was made in. Collapsing an order and then sending it back from
// "arrived" to "ordered" must not leave live work hidden; moving it on resets
// it to the default for its new column.
function overrideKey(order: Order) {
  return `${order.id}:${order.status}`
}

// Nothing prunes the stored map. It only holds orders someone explicitly
// toggled, a few dozen bytes each, and the dashboard only ever sees the active
// organization's orders -- so pruning against that list would wipe another
// organization's choices the moment the user switched teams.
export function useOrderCollapse() {
  // Per browser rather than per account: this is a view preference, and a
  // round-trip per click for it would be all cost. initOnMounted keeps the
  // server render and hydration on the defaults, so they agree; saved choices
  // apply once the page is in the browser.
  const overrides = useLocalStorage<Record<string, boolean>>(
    'orders:collapsed',
    {},
    { initOnMounted: true }
  )

  function isCollapsed(order: Order) {
    return overrides.value[overrideKey(order)] ?? collapsedByDefault(order)
  }

  // Records a choice for each order. A choice that matches the default is
  // not stored, so the default keeps governing it: a recent arrival collapsed
  // and re-expanded is still folded away automatically once its week is up.
  function setAll(orders: Order[], collapsed: boolean) {
    const keys = new Set(orders.map(overrideKey))
    const next = Object.fromEntries(
      Object.entries(overrides.value).filter(([key]) => !keys.has(key))
    )
    for (const order of orders) {
      if (collapsed !== collapsedByDefault(order)) {
        next[overrideKey(order)] = collapsed
      }
    }
    overrides.value = next
  }

  function toggle(order: Order) {
    setAll([order], !isCollapsed(order))
  }

  return { isCollapsed, toggle, setAll }
}
