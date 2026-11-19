/** JSON の値（Node・props・表示条件など）を深く写す。呼び出し側の値と切り離して持つため */
export function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
