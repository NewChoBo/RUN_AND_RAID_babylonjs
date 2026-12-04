/** A value that survives JSON, for data that crosses a bridge to another process or language. */
export type JsonValue =
  null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue };
