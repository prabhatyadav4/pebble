import { useEffect, useId, useRef } from 'react';
import rough from 'roughjs';

type SketchStrokeProps = {
  color?: string;
  innerColor?: string;
  shape?: 'ellipse' | 'rectangle';
};

export function SketchStroke({
  color = '#666666',
  innerColor = '#999994',
  shape = 'rectangle',
}: SketchStrokeProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const generatedId = useId();
  const seed = generatedId
    .split('')
    .reduce(
      (currentSeed, character) => currentSeed + character.charCodeAt(0),
      0,
    );

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) {
      return;
    }

    const draw = () => {
      const { width, height } = svg.getBoundingClientRect();
      if (width <= 0 || height <= 0) {
        return;
      }

      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      const canvas = rough.svg(svg);
      const outer =
        shape === 'ellipse'
          ? canvas.ellipse(width / 2, height / 2, width - 4, height - 4, {
              roughness: 1.4,
              bowing: 1.1,
              stroke: color,
              strokeWidth: 1,
              seed,
            })
          : canvas.rectangle(2, 2, width - 4, height - 4, {
              roughness: 1.4,
              bowing: 1.1,
              stroke: color,
              strokeWidth: 1,
              seed,
            });
      const inner =
        shape === 'ellipse'
          ? canvas.ellipse(width / 2, height / 2, width - 10, height - 10, {
              roughness: 1.6,
              bowing: 1.3,
              stroke: innerColor,
              strokeWidth: 0.65,
              seed: seed + 1,
            })
          : canvas.rectangle(5, 5, width - 10, height - 10, {
              roughness: 1.6,
              bowing: 1.3,
              stroke: innerColor,
              strokeWidth: 0.65,
              seed: seed + 1,
            });
      svg.replaceChildren(outer, inner);
    };

    draw();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', draw);
      return () => window.removeEventListener('resize', draw);
    }

    const resizeObserver = new ResizeObserver(draw);
    resizeObserver.observe(svg);
    return () => resizeObserver.disconnect();
  }, [color, innerColor, seed, shape]);

  return (
    <svg
      ref={svgRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible"
      preserveAspectRatio="none"
      viewBox="0 0 100 100"
    />
  );
}
