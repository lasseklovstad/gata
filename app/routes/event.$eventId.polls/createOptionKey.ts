/** React key for a text option. crypto.randomUUID only works on https and localhost, so it breaks when testing from a phone */
export const createOptionKey = () => Math.random().toString(36).slice(2);
