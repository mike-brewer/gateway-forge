


export function mixHexColors(colorA, colorB, percent) {
  const p = Math.max(0, Math.min(100, percent)) / 100;

  const a = hexToRgb(colorA);
  const b = hexToRgb(colorB);

  const r = Math.round(a.r + (b.r - a.r) * p);
  const g = Math.round(a.g + (b.g - a.g) * p);
  const b2 = Math.round(a.b + (b.b - a.b) * p);

  return rgbToHex(r, g, b2);
}

export function hexToRgb(hex) {
  let h = hex.replace("#", "").trim();

  // expand #rgb → #rrggbb
  if (h.length === 3) {
    h = h.split("").map(c => c + c).join("");
  }

  const num = parseInt(h, 16);

  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r, g, b) {
  return (
    "#" +
    [r, g, b]
      .map(v => v.toString(16).padStart(2, "0"))
      .join("")
  );
}
