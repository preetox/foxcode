import React from "react"

export type FoxCodeLogoVariant = "icon" | "mark" | "lockup"

export interface FoxCodeLogoProps {
  variant?: FoxCodeLogoVariant
  size?: number
  animated?: boolean
  className?: string
  showTagline?: boolean
}

/**
 * Reusable vector FOXCODE logo component matching assets/foxcode-*.svg.
 * Supports gentle floating </> brackets, tail wag, and reduced-motion.
 */
export function FoxCodeLogo({
  variant = "mark",
  size = 40,
  animated = true,
  className = "",
  showTagline = false,
}: FoxCodeLogoProps) {
  const foxMark = (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      width={size}
      height={size}
      className={`foxcode-logo ${animated ? "foxcode-logo--animated" : ""} ${className}`.trim()}
      role="img"
      aria-label="FOXCODE logo"
    >
      <defs>
        <linearGradient id="fcReactOrange" x1="15%" y1="10%" x2="85%" y2="95%">
          <stop offset="0%" stopColor="#FF8633" />
          <stop offset="55%" stopColor="#FF6B1A" />
          <stop offset="100%" stopColor="#EE540F" />
        </linearGradient>
        <linearGradient id="fcReactCream" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFF9EE" />
          <stop offset="100%" stopColor="#FDE9CE" />
        </linearGradient>
        <radialGradient id="fcReactGlow" cx="44%" cy="56%" r="52%">
          <stop offset="0%" stopColor="#FF6B1A" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#16171F" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="fcReactBg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1E1F2A" />
          <stop offset="100%" stopColor="#12131A" />
        </linearGradient>
      </defs>

      {variant === "icon" && (
        <>
          <rect x="8" y="8" width="240" height="240" rx="56" fill="url(#fcReactBg)" />
          <rect x="8" y="8" width="240" height="240" rx="56" fill="url(#fcReactGlow)" />
          <rect
            x="9"
            y="9"
            width="238"
            height="238"
            rx="55"
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="2"
          />
        </>
      )}

      {/* Floating </> tag */}
      <g
        className="foxcode-logo__code"
        transform="translate(154, 34) rotate(8)"
        fill="none"
        stroke="#F8FAFC"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M18 14 L4 28 L18 42" />
        <path d="M40 8 L28 48" />
        <path d="M50 14 L64 28 L50 42" />
      </g>

      {/* Fox mascot */}
      <g className="foxcode-logo__fox" transform="translate(4, 14)">
        <path
          d="M54 108 C48 84 48 64 56 59 C64 55 82 70 94 82 C108 70 122 54 130 56 C138 58 146 82 148 100 C156 106 164 118 164 132 C164 156 138 176 104 176 C70 176 38 160 36 144 C36 134 46 122 54 108 Z"
          fill="url(#fcReactOrange)"
          stroke="#14151C"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M62 92 C60 79 60 70 64 68 C68 67 77 77 84 85 C77 89 69 91 62 92 Z"
          fill="url(#fcReactCream)"
        />
        <path
          d="M118 82 C123 73 128 66 131 67 C135 69 138 80 139 92 C132 88 125 85 118 82 Z"
          fill="url(#fcReactCream)"
        />
        <path
          d="M42 144 C52 130 70 116 86 122 C94 125 99 132 103 136 C108 129 116 120 128 116 C142 112 154 120 158 132 C148 158 126 170 100 170 C72 170 50 158 42 144 Z"
          fill="url(#fcReactCream)"
        />
        <path
          d="M72 137 C76 129 86 129 91 136"
          fill="none"
          stroke="#14151C"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
        <path
          d="M114 134 C119 126 129 126 134 133"
          fill="none"
          stroke="#14151C"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
        <g className="foxcode-logo__tail">
          <path
            d="M52 150 C58 186 88 206 126 202 C164 198 188 168 188 136 C188 118 182 104 176 100 C172 112 166 122 156 130 C142 142 122 148 102 150 C82 152 64 152 52 150 Z"
            fill="url(#fcReactOrange)"
            stroke="#14151C"
            strokeWidth="8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M150 138 C160 129 169 119 175 104 C180 112 184 124 183 137 C182 148 176 156 168 162 C165 154 162 150 156 149 C155 144 153 141 150 138 Z"
            fill="url(#fcReactCream)"
          />
        </g>
      </g>
    </svg>
  )

  if (variant !== "lockup") {
    return foxMark
  }

  return (
    <div className={`foxcode-lockup ${className}`.trim()}>
      {foxMark}
      <span className="foxcode-lockup__divider" aria-hidden="true" />
      <div className="foxcode-lockup__text">
        <span className="foxcode-lockup__wordmark">
          <span className="foxcode-lockup__fox">FOX</span>
          <span className="foxcode-lockup__code">CODE</span>
        </span>
        {showTagline && (
          <span className="foxcode-lockup__tagline">
            Your AI. Your Machine. Your Rules.
          </span>
        )}
      </div>
    </div>
  )
}

export default FoxCodeLogo
