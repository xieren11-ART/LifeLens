import type { ReactElement } from 'react'
import type { PlatformId } from '../data'

// 图标沿用 Page 3 设计稿的 SVG 路径，保持视觉一致
type IconProps = { size?: number; color?: string; className?: string }

const wrap = (path: ReactElement, viewBox = '0 0 24 24') =>
  function Icon({ size = 24, color = 'currentColor', className }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox={viewBox}
        fill="none"
        className={className}
        stroke={color}
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {path}
      </svg>
    )
  }

export const IconSearch = wrap(<><circle cx="10.4" cy="10.4" r="6.6"/><path d="m15.4 15.4 4.7 4.7"/></>)
export const IconPeople = wrap(<><circle cx="9.2" cy="7.9" r="3.05"/><path d="M2.9 19.2c.4-4 2.7-6 6.3-6s6 2 6.4 6m.2-14.4c2.1.2 3.3 1.5 3.3 3.2s-1.2 3-2.8 3.2m1.2 2.5c2.2.7 3.4 2.4 3.7 5.2"/></>)
export const IconAssistant = wrap(<path d="M12 2.9c1.2 5.2 3.9 7.8 9.1 9.1-5.2 1.3-7.9 3.9-9.1 9.1-1.3-5.2-3.9-7.8-9.1-9.1 5.2-1.3 7.8-3.9 9.1-9.1Z"/>)
export const IconScan = wrap(<><path d="M3.6 8.1V5.6a2 2 0 0 1 2-2h2.5m7.8 0h2.5a2 2 0 0 1 2 2v2.5m0 7.8v2.5a2 2 0 0 1-2 2h-2.5m-7.8 0H5.6a2 2 0 0 1-2-2v-2.5M4.8 12s3.1-4.3 7.2-4.3 7.2 4.3 7.2 4.3-3.1 4.3-7.2 4.3-7.2-4.3-7.2-4.3Z"/><circle cx="12" cy="12" r="1.6"/></>)
export function IconBookmark({ size = 24, color = 'currentColor', className, filled = false }: IconProps & { filled?: boolean }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true"
    fill={filled ? color : 'none'} stroke={color} strokeWidth="1.8" strokeLinejoin="round">
    <path d="M6.2 4.2h11.6a.9.9 0 0 1 .9.9v15L12 16l-6.7 4.1v-15a.9.9 0 0 1 .9-.9Z" />
  </svg>
}
export const IconProfile = wrap(<><circle cx="12" cy="8" r="3.7"/><path d="M4.4 20c.4-4.1 3.3-6.3 7.6-6.3s7.2 2.2 7.6 6.3"/></>)
export const IconHistory = wrap(<path d="M3.4 10.9a8.4 8.4 0 1 1 1.4 6.2M3.4 5.5v5.4h5.4m3.3-3.8v5l3.1 2.1"/>)
export const IconFilter = wrap(<><path d="M4 7h3m4 0h9M4 16h9m4 0h3"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="16" r="2"/></>)
export const IconPlus = wrap(<path d="M12 5v14M5 12h14"/>)
export const IconChevron = wrap(<path d="m9 5.4 6.3 6.6L9 18.6"/>)
export const IconChevronLeft = wrap(<path d="m15 5.4-6.3 6.6L15 18.6"/>)
export const IconFile = wrap(<path d="M5 4.5C5 3.7 5.7 3 6.5 3h7L19 8.5v11c0 .8-.7 1.5-1.5 1.5h-11c-.8 0-1.5-.7-1.5-1.5v-15Zm8.5-1v5h5m-10 4h7m-7 3.5h5"/>)
export const IconCheck = wrap(<path d="m4.8 12.4 4.5 4.4 9.9-10.2"/>)
export const IconLink = wrap(<path d="m9 15 6-6m-4.2-2.2 2-2a4.5 4.5 0 0 1 6.4 6.4l-2 2M13.2 17.2l-2 2a4.5 4.5 0 0 1-6.4-6.4l2-2"/>)
export const IconClose = wrap(<path d="M6 6l12 12M18 6 6 18"/>)
export const IconArrowUpRight = wrap(<path d="M7 17 17 7m-8 0h8v8"/>)

// 选中方框里的白色对勾：单独加粗，小尺寸下也清晰可见
export function IconCheckBold({ size = 14, color = '#FFFFFF' }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="m5 12.5 4.7 4.6L19 7.3"
        stroke={color}
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

// 收藏爱心：outline / filled 两态
export function IconHeart({ size = 24, color = 'currentColor', filled = false }: IconProps & { filled?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 20.4 4.4 13a4.7 4.7 0 0 1 6.6-6.6l1 1 1-1a4.7 4.7 0 0 1 6.6 6.6Z" />
    </svg>
  )
}

// 房源卡片的图片占位图标
export const IconImage = wrap(<><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="m4.2 17 4.6-4.5 3.3 3.1 2.6-2.5 5.1 4.9"/></>)

// Frame 8 · LifeLens 助手
export const IconSettings = wrap(<><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1-2.8 2.8-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21h-4v-.2a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1-2.8-2.8.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3v-4h.2a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1 2.8-2.8.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3h4v.2a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1 2.8 2.8-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1h.2v4h-.2a1.6 1.6 0 0 0-1.5 1Z"/></>)
export const IconHome = wrap(<path d="m3 10.5 9-7 9 7M5.5 12.5V20h13v-7.5M9.5 20v-5h5v5"/>)
export const IconChatBubble = wrap(<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5 8 8 0 0 1-3-.6L4 20l1.6-5A7.5 7.5 0 1 1 20 11.5Z"/>)
export const IconClipboardCheck = wrap(<><rect x="5" y="4.5" width="14" height="16" rx="2"/><path d="M9 4.5V3h6v1.5M8.5 12l2 2 4-4"/></>)

// Frame 10 · 生活互助 / 收藏 / 我的
export const IconBell = wrap(<path d="M18 16.5H6l1.2-2.1V10a4.8 4.8 0 0 1 9.6 0v4.4L18 16.5ZM10 19a2 2 0 0 0 4 0"/>)
export const IconPin = wrap(<><path d="M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/></>)
export const IconChevronDown = wrap(<path d="m6 9.5 6 6 6-6"/>)
export const IconSwap = wrap(<><path d="M4 8h13l-2.6-2.6M20 16H7l2.6 2.6"/><path d="M17 8 14.4 5.4M7 16l2.6 2.6"/></>)
export const IconBook = wrap(<path d="M12 6.2c-2-1.5-4.6-1.8-7.5-1.2v13c2.9-.6 5.5-.3 7.5 1.2 2-1.5 4.6-1.8 7.5-1.2v-13c-2.9-.6-5.5-.3-7.5 1.2Zm0 0v13"/>)
export const IconBox = wrap(<><path d="m12 3 8 4.3v9.4L12 21l-8-4.3V7.3L12 3Z"/><path d="m4 7.3 8 4.3 8-4.3M12 11.6V21"/></>)
export const IconPencil = wrap(<><path d="m4 20 4.3-.9L19 8.4a2 2 0 0 0-2.8-2.8L5.5 16.3 4 20Z"/><path d="m15.6 6.4 2.8 2.8"/></>)
export const IconGraduation = wrap(<><path d="m2.5 9 9.5-4.5L21.5 9 12 13.5 2.5 9Z"/><path d="M6.5 11v4.5c0 1.4 2.5 2.8 5.5 2.8s5.5-1.4 5.5-2.8V11M21.5 9v6"/></>)
export const IconWallet = wrap(<><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 9.5h18M16 14.5h2"/></>)
export const IconDoc = wrap(<><path d="M6 3.5h8l4 4v13H6v-17Z"/><path d="M14 3.5v4h4M9 12h6M9 16h5"/></>)
export const IconHandshake = wrap(<path d="m3 11 3.2-3.2 3 1.3 2.8-1.8 2.8 1.8 3-1.3L21 11M7.5 9.3 6 12.6l3 1.4 2.8-1.4M16.5 9.3 18 12.6l-3 1.4-2.8-1.4M3 11l3.2 5.5L12 20l5.8-3.5L21 11"/>)
export const IconShield = wrap(<><path d="M12 3 4.5 6v5.5c0 4.4 3 7.6 7.5 9 4.5-1.4 7.5-4.6 7.5-9V6L12 3Z"/><path d="m9 12 2 2 4-4"/></>)
export const IconDatabase = wrap(<><ellipse cx="12" cy="6" rx="7.5" ry="2.8"/><path d="M4.5 6v5.5c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8V6M4.5 11.5V17c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8v-5.5"/></>)
export const IconHelp = wrap(<><circle cx="12" cy="12" r="9"/><path d="M9.6 9.2a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2 1-1.2 1.9M12 17h.01"/></>)

// WhatsApp 模拟场景（非产品界面）
export const IconVideo = wrap(<><rect x="3" y="6.5" width="12" height="11" rx="2.5"/><path d="m15 10.5 5-3v9l-5-3Z"/></>)
export const IconSend = wrap(<path d="m3.5 11.5 17-7-7 17-2.5-7.5-7.5-2.5Z"/>)
export const IconSparkle = wrap(<path d="M12 3.5c.7 3.7 2.3 5.3 6 6-3.7.7-5.3 2.3-6 6-.7-3.7-2.3-5.3-6-6 3.7-.7 5.3-2.3 6-6Z"/>)

// 平台标识：与 Page 3 sourceMark 一致的四个矢量图标
export function PlatformMark({ platform, size = 32 }: { platform: PlatformId; size?: number }) {
  if (platform === 'propertyguru') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <g stroke="#DC3F4D" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
          <path d="m2.1 10.3 9.6-7 9.5 7.1M4.1 12.1l7.5-5.6 7.6 5.6-7.6 5.6-7.5-5.6Z" />
          <path d="m3.7 14.8 7.9 5.9 8.6-6.4" />
        </g>
      </svg>
    )
  }
  if (platform === 'maps') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path fill="#34A853" d="M12 1.5a7.2 7.2 0 0 0-7.2 7.2c0 4.2 3.7 7.8 5.5 11.2l.9 2.1c.3.8 1.3.8 1.6 0l.9-2.1c1.8-3.4 5.5-7 5.5-11.2A7.2 7.2 0 0 0 12 1.5Z" />
        <path fill="#EA4335" d="M5.6 5.4a7.2 7.2 0 0 1 11.1-2.2L11.9 9Z" />
        <path fill="#4285F4" d="m5.6 5.4 6.3 3.6-5.8 4.3a9.7 9.7 0 0 1-1.3-4.6c0-1.2.3-2.4.8-3.3Z" />
        <path fill="#FBBC04" d="m6.1 13.3 10.6-10a7.3 7.3 0 0 1 2 2.8l-10.9 10-1.7-2.8Z" />
        <circle cx="12" cy="8.6" r="2.6" fill="#FFF" />
      </svg>
    )
  }
  if (platform === 'xhs') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="#8194D1" />
        <g fill="none" stroke="#FFF" strokeWidth="1.2">
          <circle cx="12" cy="12" r="6.5" />
          <ellipse cx="12" cy="12" rx="3" ry="6.5" />
          <path d="M5.8 10h12.4M5.8 14h12.4" />
        </g>
      </svg>
    )
  }
  return (
    <span className="zhihu-mark" style={{ width: size, height: size }} aria-hidden="true">
      知
    </span>
  )
}
