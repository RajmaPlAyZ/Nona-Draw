import { useRef } from "react";
import { Matrix4, Euler } from "three";
import { animate } from "animejs";

export function Mark() {
  const ref = useRef<HTMLImageElement>(null);
  function flip() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const turn = { angle: 0 };
    const matrix = new Matrix4();
    animate(turn, {
      angle: Math.PI * 2,
      duration: 760,
      ease: "outCubic",
      onUpdate: () => {
        matrix.makeRotationFromEuler(
          new Euler(0, turn.angle, Math.sin(turn.angle) * 0.16),
        );
        if (ref.current)
          ref.current.style.transform =
            "perspective(120px) matrix3d(" + matrix.elements.join(",") + ")";
      },
    });
  }
  return (
    <img
      ref={ref}
      width="38"
      height="38"
      src="/nona.svg"
      alt=""
      onPointerEnter={flip}
    />
  );
}
