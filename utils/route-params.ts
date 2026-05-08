export type RouteParamValue = string | string[] | undefined;

export function pickFirstParam(value: RouteParamValue) {
  return Array.isArray(value) ? value[0] : value;
}
