import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function IconFrame({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export function BookIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M12 6.6C10.4 5.2 8.2 4.5 4.5 4.8v13c3.7-.3 5.9.4 7.5 1.8 1.6-1.4 3.8-2.1 7.5-1.8v-13c-3.7-.3-5.9.4-7.5 1.8Z" />
      <path d="M12 6.6V19.6" />
      <path d="M7.2 8.7c1.3 0 2.4.2 3.2.7M7.2 11.7c1.3 0 2.4.2 3.2.7M16.8 8.7c-1.3 0-2.4.2-3.2.7M16.8 11.7c-1.3 0-2.4.2-3.2.7" />
    </IconFrame>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M4.5 12h14" />
      <path d="m13 6.5 5.5 5.5-5.5 5.5" />
    </IconFrame>
  );
}

export function PauseIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M8.5 5.5v13M15.5 5.5v13" strokeWidth="2.4" />
    </IconFrame>
  );
}

export function PlayIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M8 5.4v13.2L18.6 12 8 5.4Z" fill="currentColor" stroke="none" />
    </IconFrame>
  );
}

export function StepIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M7.2 6.2v11.6L16 12 7.2 6.2Z" fill="currentColor" stroke="none" />
      <path d="M18.2 6.2v11.6" strokeWidth="2.2" />
    </IconFrame>
  );
}

export function RestartIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M19 7v5h-5" />
      <path d="M19 12a7 7 0 1 0-1.9 4.8" />
    </IconFrame>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M12 4v11M7.8 11.2 12 15.4l4.2-4.2M5 19.5h14" />
    </IconFrame>
  );
}

export function UploadIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M12 15V4M7.8 8.2 12 4l4.2 4.2M5 19.5h14" />
    </IconFrame>
  );
}

export function ChevronLeftIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="m14.5 6-6 6 6 6" />
    </IconFrame>
  );
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="m9.5 6 6 6-6 6" />
    </IconFrame>
  );
}

export function SkipBackIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M18.5 6.5v11L9 12l9.5-5.5Z" fill="currentColor" stroke="none" />
      <path d="M5.5 6.5v11" strokeWidth="2.2" />
    </IconFrame>
  );
}

export function SkipForwardIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M5.5 6.5v11L15 12 5.5 6.5Z" fill="currentColor" stroke="none" />
      <path d="M18.5 6.5v11" strokeWidth="2.2" />
    </IconFrame>
  );
}

export function HistoryIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4 9.5" />
      <path d="M4 4.5v5h5" />
      <path d="M12 8v4.3l2.8 1.7" />
    </IconFrame>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
    </IconFrame>
  );
}

export function UsersIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <circle cx="9" cy="8.5" r="3" />
      <path d="M3.4 19.2c.2-3.1 2.4-5 5.6-5s5.4 1.9 5.6 5" />
      <path d="M15.3 6.3a2.7 2.7 0 0 1 0 5" />
      <path d="M16.4 14.5c2.5.2 4.1 1.9 4.3 4.7" />
    </IconFrame>
  );
}

export function HumanComputerIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <circle cx="8" cy="8.2" r="3" />
      <path d="M2.7 19c.2-3 2.2-4.8 5.3-4.8s5.1 1.8 5.3 4.8" />
      <rect x="14" y="9.2" width="7.2" height="7.2" rx="1.6" />
      <path d="M17.6 6.8v2.3M14 12.8h7.2" />
      <circle cx="16.5" cy="15.5" r=".7" fill="currentColor" stroke="none" />
      <circle cx="19" cy="15.5" r=".7" fill="currentColor" stroke="none" />
    </IconFrame>
  );
}

export function CpuIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <rect x="6.5" y="6.5" width="11" height="11" rx="2.2" />
      <rect x="9.7" y="9.7" width="4.6" height="4.6" rx=".8" />
      <path d="M9 3.2v3.3M15 3.2v3.3M9 17.5v3.3M15 17.5v3.3M3.2 9h3.3M3.2 15h3.3M17.5 9h3.3M17.5 15h3.3" />
    </IconFrame>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="m6.5 9.2 5.5 5.6 5.5-5.6" />
    </IconFrame>
  );
}

export function FlipBoardIcon(props: IconProps) {
  return (
    <IconFrame {...props}>
      <path d="M4.2 8.4A8.4 8.4 0 0 1 18.8 7.2" />
      <path d="M19.2 3.2v4.4h-4.4" />
      <path d="M19.8 15.6A8.4 8.4 0 0 1 5.2 16.8" />
      <path d="M4.8 20.8v-4.4h4.4" />
    </IconFrame>
  );
}
