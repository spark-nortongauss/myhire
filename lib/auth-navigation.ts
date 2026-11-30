export function safeNext(value: string | null, fallback = "/dashboard") {
  if (
    !value ||
    !/^\/(dashboard|jobs|interview-prep|preparation|files|settings|job-finder|v2)(\/|\?|$)/.test(
      value,
    ) ||
    /[\\\r\n]/.test(value)
  )
    return fallback;
  return value;
}
