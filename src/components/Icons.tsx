import React from "react"

interface IconProps {
  size?: number
  className?: string
}

const baseProps = (size: number, className: string) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.85,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className,
  "aria-hidden": true as const,
})

export const IconWorkspace = ({ size = 18, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <path d="M9 3v18" />
    <path d="M13 8h4" />
    <path d="M13 12h4" />
  </svg>
)

export const IconFolder = ({ size = 18, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
  </svg>
)

export const IconBot = ({ size = 18, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 8V4H8" />
    <rect x="4" y="8" width="16" height="12" rx="3" />
    <path d="M9 13v2" />
    <path d="M15 13v2" />
    <path d="M2 14h2" />
    <path d="M20 14h2" />
  </svg>
)

export const IconGit = ({ size = 18, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="18" cy="18" r="3" />
    <circle cx="6" cy="6" r="3" />
    <path d="M13 6h3a2 2 0 0 1 2 2v7" />
    <path d="M6 9v12" />
  </svg>
)

export const IconCpu = ({ size = 18, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="6" y="6" width="12" height="12" rx="2" />
    <rect x="9" y="9" width="6" height="6" />
    <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
  </svg>
)

export const IconBlocks = ({ size = 18, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <path d="M14 17.5h7M17.5 14v7" />
  </svg>
)

export const IconSettings = ({ size = 18, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
  </svg>
)

export const IconTerminal = ({ size = 16, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="m4 17 6-5-6-5" />
    <path d="M12 19h8" />
  </svg>
)

export const IconSearch = ({ size = 16, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" />
  </svg>
)

export const IconSend = ({ size = 16, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="m22 2-7 20-4-9-9-4Z" />
    <path d="M22 2 11 13" />
  </svg>
)

export const IconFile = ({ size = 15, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
    <path d="M14 2v6h6" />
  </svg>
)

export const IconCheck = ({ size = 15, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
)

export const IconClose = ({ size = 16, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
)

export const IconShield = ({ size = 16, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
  </svg>
)

export const IconPlay = ({ size = 15, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <polygon points="6 3 20 12 6 21 6 3" />
  </svg>
)

export const IconPlus = ({ size = 15, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
)

export const IconTrash = ({ size = 15, className = "" }: IconProps) => (
  <svg {...baseProps(size, className)}>
    <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
  </svg>
)
