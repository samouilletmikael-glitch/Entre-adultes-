const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
};

const Svg = ({ size = 22, children, ...rest }) => (
  <svg {...base} width={size} height={size} {...rest}>
    {children}
  </svg>
);

export const IconHeart = (p) => (
  <Svg {...p}>
    <path d="M12 20.3S4.5 15.7 4.5 9.8A4.3 4.3 0 0 1 12 6.6a4.3 4.3 0 0 1 7.5 3.2c0 5.9-7.5 10.5-7.5 10.5Z" />
  </Svg>
);
export const IconHeartFill = (p) => (
  <Svg {...p} fill="currentColor" stroke="none">
    <path d="M12 20.3S4.5 15.7 4.5 9.8A4.3 4.3 0 0 1 12 6.6a4.3 4.3 0 0 1 7.5 3.2c0 5.9-7.5 10.5-7.5 10.5Z" />
  </Svg>
);
export const IconStar = (p) => (
  <Svg {...p}>
    <path d="m12 3.4 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17.4l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" />
  </Svg>
);
export const IconStarFill = (p) => (
  <Svg {...p} fill="currentColor" stroke="none">
    <path d="m12 3.4 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17.4l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" />
  </Svg>
);
export const IconChat = (p) => (
  <Svg {...p}>
    <path d="M20.5 11.6a7.6 7.6 0 0 1-11 6.7L4 19.8l1.4-4.4a7.6 7.6 0 1 1 15.1-3.8Z" />
  </Svg>
);
export const IconSearch = (p) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="6.6" />
    <path d="m20 20-4.2-4.2" />
  </Svg>
);
export const IconUser = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="8.2" r="3.9" />
    <path d="M4.4 20.4c0-4 3.5-6 7.6-6s7.6 2 7.6 6" />
  </Svg>
);
export const IconBell = (p) => (
  <Svg {...p}>
    <path d="M6.2 9.4a5.8 5.8 0 0 1 11.6 0c0 4.6 1.9 5.8 1.9 5.8H4.3s1.9-1.2 1.9-5.8Z" />
    <path d="M10.3 19.3a1.9 1.9 0 0 0 3.4 0" />
  </Svg>
);
export const IconCrown = (p) => (
  <Svg {...p}>
    <path d="M4 18.2h16l-1.5-9.4-4.4 3.9L12 6.4 9.9 12.7 5.5 8.8Z" />
    <path d="M4 18.2h16" />
  </Svg>
);
export const IconArrowLeft = (p) => (
  <Svg {...p}>
    <path d="m14.5 5-7 7 7 7" />
  </Svg>
);
export const IconChevron = (p) => (
  <Svg {...p}>
    <path d="m9 5 7 7-7 7" />
  </Svg>
);
export const IconSend = (p) => (
  <Svg {...p}>
    <path d="M4.6 11.4 20 4.2l-5.9 15.6-3-6.5Z" />
    <path d="m11.1 13.3 4-4.3" />
  </Svg>
);
export const IconX = (p) => (
  <Svg {...p}>
    <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
  </Svg>
);
export const IconFlag = (p) => (
  <Svg {...p}>
    <path d="M5.6 21V4.2M5.6 4.2h11.6l-1.7 4.2 1.7 4.2H5.6" />
  </Svg>
);
export const IconShield = (p) => (
  <Svg {...p}>
    <path d="M12 3.2 19 6v5c0 5-3.1 8.1-7 9.8-3.9-1.7-7-4.8-7-9.8V6Z" />
    <path d="m9.2 12 2 2 3.6-3.8" />
  </Svg>
);
export const IconBlock = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.4" />
    <path d="m6.2 6.2 11.6 11.6" />
  </Svg>
);
export const IconCamera = (p) => (
  <Svg {...p}>
    <path d="M4.5 8.5h3l1.3-2h6.4l1.3 2h3v10.2h-15Z" />
    <circle cx="12" cy="13.4" r="3.1" />
  </Svg>
);
export const IconLogout = (p) => (
  <Svg {...p}>
    <path d="M10 4.5H5.4v15H10" />
    <path d="m15 8.2 3.8 3.8-3.8 3.8M18.8 12H9.5" />
  </Svg>
);
export const IconMatch = (p) => (
  <Svg {...p}>
    <path d="M12 20.3S4.5 15.7 4.5 9.8A4.3 4.3 0 0 1 12 6.6a4.3 4.3 0 0 1 7.5 3.2c0 5.9-7.5 10.5-7.5 10.5Z" />
    <path d="M9 11.6 11.1 13.7 15.2 9.6" />
  </Svg>
);
export const IconUnlink = (p) => (
  <Svg {...p}>
    <path d="M9.5 14.5 14.5 9.5" />
    <path d="M11 6.8 12.6 5.2a3.6 3.6 0 0 1 5.1 5.1L16.1 12" />
    <path d="M7.9 12 6.3 13.6a3.6 3.6 0 0 0 5.1 5.1l1.6-1.6" />
  </Svg>
);
export const IconUndo = (p) => (
  <Svg {...p}>
    <path d="M4 9h9.5a5.5 5.5 0 0 1 0 11H8" />
    <path d="M7.5 5.5 4 9l3.5 3.5" />
  </Svg>
);
export const IconPin = (p) => (
  <Svg {...p}>
    <path d="M12 21s-5.8-5.1-5.8-9.8a5.8 5.8 0 1 1 11.6 0C17.8 15.9 12 21 12 21Z" />
    <circle cx="12" cy="11" r="2.1" />
  </Svg>
);
export const IconPlus = (p) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);
export const IconSpark = (p) => (
  <Svg {...p}>
    <path d="M12 3.5 13.6 9 19 10.6 13.6 12.2 12 17.7 10.4 12.2 5 10.6 10.4 9Z" />
    <path d="M18.6 16.4 19.3 18l1.6.7-1.6.7-.7 1.6-.7-1.6-1.6-.7 1.6-.7Z" />
  </Svg>
);
export const IconLock = (p) => (
  <Svg {...p}>
    <rect x="5" y="10.4" width="14" height="9.6" rx="2.4" />
    <path d="M8.2 10.4V8a3.8 3.8 0 0 1 7.6 0v2.4" />
  </Svg>
);
export const IconSliders = (p) => (
  <Svg {...p}>
    <path d="M4 7.5h10M18 7.5h2M4 16.5h4M12 16.5h8" />
    <circle cx="16" cy="7.5" r="2" />
    <circle cx="10" cy="16.5" r="2" />
  </Svg>
);
export const IconMore = (p) => (
  <Svg {...p}>
    <circle cx="5.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
    <circle cx="18.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
  </Svg>
);
export const IconTrash = (p) => (
  <Svg {...p}>
    <path d="M5.2 7.2h13.6M9.4 7.2V4.9h5.2v2.3" />
    <path d="M7 7.2l.9 11.6h8.2L17 7.2" />
    <path d="M10.4 10.6v5.2M13.6 10.6v5.2" />
  </Svg>
);
export const IconCheck = (p) => (
  <Svg {...p}>
    <path d="M5 12.6l4.3 4.2L19 6.8" />
  </Svg>
);
