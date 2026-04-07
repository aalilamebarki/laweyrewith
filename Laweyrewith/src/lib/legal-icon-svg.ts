export function legalIconSvg(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffff;
  const hue  = 190 + (h % 50);
  const main = `hsl(${hue},55%,42%)`;
  const pan  = `hsl(${hue},40%,92%)`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 110" width="82" height="90" style="display:block; margin:0 auto;">
    <rect x="47.5" y="22" width="5" height="62" rx="2" fill="${main}"/>
    <rect x="26" y="81" width="48" height="6" rx="3" fill="${main}"/>
    <rect x="10" y="20" width="80" height="4" rx="2" fill="${main}"/>
    <circle cx="50" cy="22" r="6" fill="${main}"/>
    <line x1="19" y1="24" x2="19" y2="46" stroke="${main}" stroke-width="2"/>
    <line x1="81" y1="24" x2="81" y2="46" stroke="${main}" stroke-width="2"/>
    <line x1="6"  y1="46" x2="32" y2="46" stroke="${main}" stroke-width="2"/>
    <line x1="68" y1="46" x2="94" y2="46" stroke="${main}" stroke-width="2"/>
    <path d="M6 46 Q19 64 32 46" fill="${pan}" stroke="${main}" stroke-width="1.8"/>
    <path d="M68 46 Q81 64 94 46" fill="${pan}" stroke="${main}" stroke-width="1.8"/>
  </svg>`;
}
