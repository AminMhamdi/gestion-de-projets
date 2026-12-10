/** Couleur stable par élément (même projet → même couleur partout). */
const GRADS = ['grad-pink', 'grad-violet', 'grad-orange', 'grad-teal', 'grad-blue', 'grad-emerald', 'grad-yellow', 'grad-red'] as const;
const HEX = ['#f472b6', '#a78bfa', '#fb923c', '#2dd4bf', '#60a5fa', '#34d399', '#facc15', '#f87171'] as const;

function hash(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}
export const gradFor = (id: string) => GRADS[hash(id) % GRADS.length]!;
export const hexFor = (id: string) => HEX[hash(id) % HEX.length]!;
export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => w.length > 2 || /^[A-Z0-9]/.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || name.slice(0, 2).toUpperCase();
