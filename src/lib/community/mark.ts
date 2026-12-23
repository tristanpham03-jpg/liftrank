import { GLYPHS, UNITS } from "./glyphs";

/** An overlay the size of the photo: "@username" in slanted, staggered rows, so no crop of a body is without it. */
export function markSvg(username: string, width: number, height: number): string {
  const text = `@${username.toLowerCase()}`;
  let advance = 0;
  const letters: string[] = [];
  for (const c of text) {
    const g = GLYPHS[c];
    if (!g) throw new Error("no outline for a character in this username");
    letters.push(`<path d="${g[1]}" transform="translate(${advance} 0)"/>`);
    advance += g[0];
  }
  const size = Math.max(9, Math.min(width, height) * 0.042);
  const k = size / UNITS;
  const stepX = advance * k + size * 2.6;
  const stepY = size * 5.2;
  const reach = Math.hypot(width, height) / 2 + stepX;
  const rows: string[] = [];
  let row = 0;
  for (let y = -reach; y <= reach; y += stepY, row++) {
    for (let x = -reach - (row % 2 ? stepX / 2 : 0); x <= reach; x += stepX) {
      rows.push(`<use href="#n" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${k.toFixed(5)} ${(-k).toFixed(5)})"/>`);
    }
  }
  // Light fill with a thin dark edge: readable on skin, dark gyms and white walls alike.
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><g id="n">${letters.join("")}</g></defs>` +
    `<g transform="translate(${width / 2} ${height / 2}) rotate(-24)" fill="#fff" fill-opacity="0.17" stroke="#000" stroke-opacity="0.13" stroke-width="${UNITS * 0.05}" paint-order="stroke">${rows.join("")}</g></svg>`
  );
}
