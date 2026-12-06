export function CutecoreDecor() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Top-right pastel sparkles & cloud */}
      <svg
        viewBox="0 0 220 180"
        fill="none"
        className="cutecore-float-slow absolute -top-2 right-2 sm:right-8 w-44 sm:w-56 opacity-75"
      >
        {/* Soft pastel cloud */}
        <path
          d="M126 70c-12 0-22 8-24 19-9 1-16 8-16 17 0 10 8 18 18 18h66c12 0 22-9 22-21 0-11-8-20-19-21-4-13-16-22-30-22-7 0-13 2-17 10Z"
          fill="#FFE4F0"
          fillOpacity="0.65"
        />
        {/* 4-point sparkle large */}
        <path
          d="M66 30 C66 43 72 49 85 49 C72 49 66 55 66 68 C66 55 60 49 47 49 C60 49 66 43 66 30 Z"
          fill="#F9A8D4"
          className="cutecore-twinkle"
        />
        {/* 4-point sparkle lilac */}
        <path
          d="M174 22 C174 30 178 34 186 34 C178 34 174 38 174 46 C174 38 170 34 162 34 C170 34 174 30 174 22 Z"
          fill="#D8B4FE"
          className="cutecore-twinkle-delayed"
        />
        {/* Tiny heart */}
        <path
          d="M104 34c-2.5-3.2-7.5-2.6-8.8 1.2-1.2 3.4 1.6 6.8 8.8 11.1 7.2-4.3 10-7.7 8.8-11.1-1.3-3.8-6.3-4.4-8.8-1.2Z"
          fill="#FBCFE8"
          stroke="#F472B6"
          strokeOpacity="0.45"
          strokeWidth="1.2"
        />
        {/* Tiny dots */}
        <circle cx="42" cy="86" r="3" fill="#FDE68A" fillOpacity="0.85" />
        <circle cx="192" cy="72" r="2.5" fill="#F9A8D4" fillOpacity="0.7" />
      </svg>

      {/* Bottom-right coquette ribbon bow & sparkles */}
      <svg
        viewBox="0 0 200 170"
        fill="none"
        className="cutecore-float-reverse absolute bottom-14 md:bottom-4 right-3 sm:right-8 w-36 sm:w-44 opacity-65"
      >
        {/* Ribbon bow */}
        <g transform="translate(88 84) rotate(-8)">
          <path
            d="M0 0 C-18 -18 -40 -14 -38 4 C-36 18 -14 14 0 3 Z"
            fill="#FFD6E8"
            stroke="#EC5B99"
            strokeOpacity="0.38"
            strokeWidth="1.6"
          />
          <path
            d="M0 0 C18 -18 40 -14 38 4 C36 18 14 14 0 3 Z"
            fill="#FFD6E8"
            stroke="#EC5B99"
            strokeOpacity="0.38"
            strokeWidth="1.6"
          />
          <path
            d="M-3 6 C-12 18 -20 30 -24 40 L-12 34 L-4 42 C-2 30 0 18 -1 6"
            fill="#FFE4F0"
            stroke="#EC5B99"
            strokeOpacity="0.35"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M3 6 C12 18 20 30 24 40 L12 34 L4 42 C2 30 0 18 1 6"
            fill="#FFE4F0"
            stroke="#EC5B99"
            strokeOpacity="0.35"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <ellipse
            cx="0"
            cy="2"
            rx="6.5"
            ry="5.5"
            fill="#F9A8D4"
            stroke="#EC5B99"
            strokeOpacity="0.4"
            strokeWidth="1.4"
          />
        </g>
        {/* Sparkles around bow */}
        <path
          d="M150 42 C150 51 154 55 163 55 C154 55 150 59 150 68 C150 59 146 55 137 55 C146 55 150 51 150 42 Z"
          fill="#F9A8D4"
          className="cutecore-twinkle-delayed"
        />
        <path
          d="M36 116 C36 122 39 125 45 125 C39 125 36 128 36 134 C36 128 33 125 27 125 C33 125 36 122 36 116 Z"
          fill="#C4B5FD"
          className="cutecore-twinkle"
        />
        <circle cx="158" cy="118" r="3" fill="#FDE68A" fillOpacity="0.8" />
      </svg>
    </div>
  );
}
