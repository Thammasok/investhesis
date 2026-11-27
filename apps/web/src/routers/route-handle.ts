import type { Params } from "react-router"
import { i18n } from "@/i18n/i18n"
import { loose, type AnyT } from "@/i18n/loose-t"

/** Per-route data read by the layout. `crumb` labels the route in the header breadcrumb. */
export type RouteHandle = {
  /**
   * A catalogue key (`common:crumbs.stocks`), or a function of the route params, its loader data
   * (`undefined` without a loader) and `t`. A string that is not a key is shown as written.
   */
  crumb?: string | ((params: Params, data: unknown, t: AnyT) => string)
}

export function crumbOf(handle: unknown, params: Params, data: unknown, t: AnyT): string | undefined {
  if (typeof handle !== "object" || handle === null || !("crumb" in handle)) return undefined
  const { crumb } = handle as RouteHandle
  if (typeof crumb === "function") return crumb(params, data, t)
  if (crumb === undefined) return undefined
  return i18n.exists(crumb) ? loose(t)(crumb) : crumb
}
