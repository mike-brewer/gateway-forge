import React from "react";

function clamp01(x) {
  x = x % 1;
  if (x < 0) x += 1;
  return x;
}

/**
 * Moon rendered via CSS inset box-shadow (static, no animation).
 * phase: 0..1 where 0=FULL, 0.5=NEW, 1=FULL
 *
 * reverse:
 * - false (default): lit side progresses one way
 * - true: lit side is mirrored, but still FULL->NEW->FULL
 */
export const Moon = React.memo(function Moon({
  numerator,
  denominator,
  phase,
  size = 15,
  dark = "#0a0a0a",
  light = "whitesmoke",
  outline = "rgba(255,255,255,0.25)",
  outlineWidth = 1,
  reverse = false,
  padding = 0
}) {
  const p = clamp01(
    typeof phase === "number"
      ? phase
      : (denominator ? numerator / denominator : 0)
  );

  // 1 at FULL (0/1), 0 at NEW (0.5)
  const mag01 = Math.abs(1 - 2 * p);
  const magPx = mag01 * size;

  // default direction: first half one side, second half the other
  let sign = p < 0.5 ? 1 : -1;

  // reverse mirrors which side is lit (does not change phase timing)
  if (reverse) sign *= -1;

  const offset = sign * magPx;

  return (
    <div
      style={{
        width: size,
        height: size,
        margin: padding ?? 0,
        borderRadius: "50%",
        background: dark,
        boxShadow: `inset ${offset}px 0 ${light}`,
        outline: `${outlineWidth}px solid ${outline}`,
        boxSizing: "border-box",
      }}
    />
  );
})
