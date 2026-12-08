import { useId } from 'react';

type PebbleProps = {
  size?: number;
  decorative?: boolean;
  className?: string;
};

export function Pebble({
  size = 32,
  decorative = false,
  className = '',
}: PebbleProps) {
  const id = useId().replaceAll(':', '');
  const gradientId = `pebble-gradient-${id}`;
  const shadowId = `pebble-shadow-${id}`;

  return (
    <svg
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : 'Pebble'}
      className={`inline-block shrink-0 align-middle ${className}`}
      height={size * 0.76}
      role={decorative ? undefined : 'img'}
      viewBox="0 0 100 76"
      width={size}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <radialGradient
          cx="24%"
          cy="18%"
          gradientUnits="objectBoundingBox"
          id={gradientId}
          r="92%"
        >
          <stop offset="0%" stopColor="#f4f4f2" />
          <stop offset="28%" stopColor="#d2d2ce" />
          <stop offset="66%" stopColor="#858681" />
          <stop offset="100%" stopColor="#3d3e3b" />
        </radialGradient>
        <filter height="300%" id={shadowId} width="220%" x="-60%" y="-100%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>
      <ellipse
        cx="52"
        cy="66"
        fill="#222222"
        filter={`url(#${shadowId})`}
        opacity="0.32"
        rx="34"
        ry="4.4"
      />
      <g transform="rotate(-12 50 40)">
        <path
          d="M7.8 41.1C9.1 27.1 21.3 14.4 38.2 11.6c15.8-2.6 32.7 2 44 12.1 8 7.2 11.3 18.4 7.2 28.1-4.9 11.7-18.9 17.4-34.4 17.9-16.2.5-34.4-3.1-43.4-13.2-3.8-4.2-5-9.5-3.8-15.4Z"
          fill={`url(#${gradientId})`}
          stroke="#444541"
          strokeWidth="1.1"
        />
        <path
          d="M19.8 34.2c4.2-9.4 13-15.5 24-17.7"
          fill="none"
          opacity="0.56"
          stroke="#fafaf8"
          strokeLinecap="round"
          strokeWidth="2"
        />
        <g fill="#f7f7f4">
          <circle cx="34" cy="27" opacity="0.48" r="1.35" />
          <circle cx="42" cy="22.5" opacity="0.34" r="0.9" />
          <circle cx="28" cy="36" opacity="0.4" r="0.8" />
          <circle cx="48" cy="31" opacity="0.26" r="0.7" />
          <circle cx="37" cy="39" opacity="0.3" r="0.6" />
        </g>
      </g>
    </svg>
  );
}
