/**
 * 站点用到的图标。全部写成 24×24 描边路径，不引图标库——
 * 官网就这几个图标，装一整个 lucide 不值当。
 */

const base = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

export function IconNode(props) {
  return (
    <svg {...base} {...props}>
      <path d='m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z' />
      <path d='M8.5 9.5 12 11.7l3.5-2.2' />
      <path d='M12 11.7V21' />
    </svg>
  );
}

export function IconFolder(props) {
  return (
    <svg {...base} {...props}>
      <path d='M3 7.5A2.5 2.5 0 0 1 5.5 5h3.2c.6 0 1.2.2 1.6.6L12 7h6.5A2.5 2.5 0 0 1 21 9.5v7A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5v-9Z' />
      <path d='M9 13.5 11 15.5l4-4.5' />
    </svg>
  );
}

export function IconGroup(props) {
  return (
    <svg {...base} {...props}>
      <rect x='3' y='3' width='7.5' height='7.5' rx='2' />
      <rect x='13.5' y='3' width='7.5' height='7.5' rx='2' />
      <rect x='3' y='13.5' width='7.5' height='7.5' rx='2' />
      <path d='M17.25 13.5v7.5M13.5 17.25H21' />
    </svg>
  );
}

export function IconStar(props) {
  return (
    <svg {...base} {...props}>
      <path d='m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8L12 3.6Z' />
    </svg>
  );
}

export function IconMemo(props) {
  return (
    <svg {...base} {...props}>
      <path d='M6 3.5h9L19.5 8v12.5H6z' />
      <path d='M14.5 3.5V8h5' />
      <path d='M9 12h7M9 15.5h5' />
    </svg>
  );
}

export function IconClipboard(props) {
  return (
    <svg {...base} {...props}>
      <rect x='6' y='4.5' width='12' height='16' rx='2.5' />
      <path d='M9.5 4.5V3h5v1.5' />
      <path d='M9.5 10h5M9.5 13.5h5M9.5 17h3' />
    </svg>
  );
}

export function IconCloud(props) {
  return (
    <svg {...base} {...props}>
      <path d='M7.5 18.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6-1.3A3.9 3.9 0 0 1 17 18.5Z' />
      <path d='M12 10.5v6M9.7 14.2 12 16.5l2.3-2.3' />
    </svg>
  );
}

export function IconCoffee(props) {
  return (
    <svg {...base} {...props}>
      <path d='M4 8h11v6.5a3.5 3.5 0 0 1-3.5 3.5H7.5A3.5 3.5 0 0 1 4 14.5Z' />
      <path d='M15 9.5h1.8a2.7 2.7 0 0 1 0 5.4H15' />
      <path d='M4 21h12' />
    </svg>
  );
}

export function IconGame(props) {
  return (
    <svg {...base} {...props}>
      <path d='M7.5 7h9a4.5 4.5 0 0 1 4.4 5.4l-.8 4A4.2 4.2 0 0 1 16 19.6l-1.3-1.6a1.4 1.4 0 0 0-1.1-.5h-3.2a1.4 1.4 0 0 0-1.1.5L8 19.6a4.2 4.2 0 0 1-4.1-3.2l-.8-4A4.5 4.5 0 0 1 7.5 7Z' />
      <path d='M7.5 11v3M6 12.5h3' />
      <circle cx='16' cy='11.6' r='.9' />
      <circle cx='17.6' cy='13.8' r='.9' />
    </svg>
  );
}

export function IconPalette(props) {
  return (
    <svg {...base} {...props}>
      <path d='M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-.9 2-1.9 0-1.4 1-2.1 2.3-2.1H18a3 3 0 0 0 3-3 8.6 8.6 0 0 0-9-10Z' />
      <circle cx='8.2' cy='11' r='1' />
      <circle cx='11.8' cy='8' r='1' />
      <circle cx='15.8' cy='10.2' r='1' />
    </svg>
  );
}

export function IconSun(props) {
  return (
    <svg {...base} {...props}>
      <circle cx='12' cy='12' r='4' />
      <path d='M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4 5.2 18.8' />
    </svg>
  );
}

export function IconMoon(props) {
  return (
    <svg {...base} {...props}>
      <path d='M20 14.5A8 8 0 0 1 9.5 4 8.2 8.2 0 1 0 20 14.5Z' />
    </svg>
  );
}

export function IconGlobe(props) {
  return (
    <svg {...base} {...props}>
      <circle cx='12' cy='12' r='8.5' />
      <path d='M3.5 12h17M12 3.5c2.2 2.4 3.3 5.3 3.3 8.5s-1.1 6.1-3.3 8.5c-2.2-2.4-3.3-5.3-3.3-8.5S9.8 5.9 12 3.5Z' />
    </svg>
  );
}

export function IconGithub(props) {
  return (
    <svg {...base} {...props}>
      <path d='M9 20.5c-4 -1.2 -5.5 -4 -5.5 -7.5a6.4 6.4 0 0 1 1.9 -4.6c-.2 -1.2 0 -2.4 .6 -3.4 1.6 .2 2.9 .9 3.8 1.7 1.4 -.4 3 -.4 4.4 0.1 .9 -.8 2.2 -1.6 3.8 -1.8 .6 1 .8 2.2 .6 3.4a6.4 6.4 0 0 1 1.9 4.6c0 3.5 -1.5 6.3 -5.5 7.5' />
      <path d='M9 20.5v-3c0 -1 .4 -1.7 1 -2.1 -3 -.4 -4.5 -2 -4.5 -5' />
      <path d='M15 20.5v-3c0 -1 -.4 -1.7 -1 -2.1 3 -.4 4.5 -2 4.5 -5' />
    </svg>
  );
}

export function IconArrow(props) {
  return (
    <svg {...base} {...props}>
      <path d='M4.5 12h15M14 6.5l5.5 5.5L14 17.5' />
    </svg>
  );
}

export function IconDownload(props) {
  return (
    <svg {...base} {...props}>
      <path d='M12 4v10M7.5 10.5 12 15l4.5-4.5' />
      <path d='M4.5 16.5v2A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-2' />
    </svg>
  );
}

export function IconWindows(props) {
  return (
    <svg {...base} {...props}>
      <path d='M4 5.5 10.5 4.6v7H4ZM12 4.4 20 3v8.5h-8ZM4 12.5h6.5v7L4 18.5ZM12 12.5h8V21l-8-1.1Z' />
    </svg>
  );
}

export function IconApple(props) {
  return (
    <svg {...base} {...props}>
      <rect x='3.5' y='5' width='17' height='11' rx='2' />
      <path d='M2 19h20M9.5 19h5' />
    </svg>
  );
}

export function IconLinux(props) {
  return (
    <svg {...base} {...props}>
      <rect x='3.5' y='4.5' width='17' height='15' rx='3' />
      <path d='m7.5 10 2.5 2-2.5 2M12.5 14.5h4' />
    </svg>
  );
}
