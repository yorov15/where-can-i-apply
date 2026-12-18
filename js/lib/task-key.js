export function taskHash(text) {
  let h = 5381;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.codePointAt(index);
    h = ((h * 33) ^ code) >>> 0;
    if (code >= 0x10000) index += 1;
  }
  return h.toString(36);
}

export const taskKey = (id, text) => `${id}#${taskHash(text)}`;
