// Small helpers shared by several modules. Declared once here: the build joins every module into one script,
// so the same name declared in two modules would break the whole page.
export const TODAY_TAG_ID = 'TODAY';
export const norm = (s) => String(s).trim().replace(/\s+/g, ' ').toLowerCase();
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
