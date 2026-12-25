/** A random name. `crypto.randomUUID` is missing on pages without https, such as the link for phones on the same Wi-Fi. */
export function newId(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
