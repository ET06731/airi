/**
 * https://github.com/rolldown/tsdown/blob/a7e267ab7f4e836e836dab5cecf029fc35fd1939/src/utils/general.ts
 */
export function toArray<T>(
  val: T | T[] | null | undefined,
  defaultValue?: T,
): T[] {
  if (Array.isArray(val)) {
    return val
  }
  else if (val == null) {
    if (defaultValue)
      return [defaultValue]
    return []
  }
  else {
    return [val]
  }
}

export function resolveComma<T extends string>(arr: T[]): T[] {
  return arr.flatMap(format => format.split(',') as T[])
}

export function resolveRegex<T>(str: T): T | RegExp {
  if (
    typeof str === 'string'
    && str.length > 2
    && str[0] === '/'
    && str.at(-1) === '/'
  ) {
    return new RegExp(str.slice(1, -1))
  }
  return str
}
