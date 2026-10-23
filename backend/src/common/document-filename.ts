/** Replace path separators, ASCII controls and bidi controls in uploaded names. */
export function safeDocumentFilename(value: string): string {
  return Array.from(value, (char) => {
    const code = char.charCodeAt(0);
    return code < 32 ||
      code === 127 ||
      /[/\\\u202a-\u202e\u2066-\u2069]/u.test(char)
      ? '_'
      : char;
  }).join('');
}
