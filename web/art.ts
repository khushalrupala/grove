// Isometric projection of a stepped field with a single lifted package.
export function landscape() {
  const tiles = []
  for (let row = -16; row <= 16; row++) {
    for (let col = -16; col <= 16; col++) {
      if ((row + col) % 2) continue
      const radius = Math.hypot(row, col)
      const height = radius < 3 ? 0 : Math.max(0, Math.round(
        6 - radius * 0.55 + 1.6 * Math.sin(col * 0.64 + row * 0.32),
      )) * 10
      const top = height ? "#fafbfe" : "white"
      const x = 320 + col * 27
      const y = 254 + row * 14
      tiles.push(`<g transform="translate(${x} ${y-height})">
        <path fill="#e5e8ee" d="M-27 0 0 14v${height}l-27-14Z"/>
        <path fill="#f1f3f7" d="M27 0 0 14v${height}l27-14Z"/>
        <path fill="${top}" d="M-27 0 0-14 27 0 0 14Z"/></g>`)
    }
  }
  return `<svg viewBox="0 0 640 420" aria-hidden="true">
    <defs>
      <radialGradient id="fade"><stop offset="45%" stop-color="white"/><stop offset="100%" stop-color="white" stop-opacity="0"/></radialGradient>
      <mask id="edge"><rect width="640" height="420" fill="url(#fade)"/></mask>
      <linearGradient id="blue" x2="1" y2="1"><stop stop-color="#649fff"/><stop offset="1" stop-color="#205aff"/></linearGradient>
      <pattern id="lines" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><path stroke="white" stroke-opacity=".25" d="M0 0v4"/></pattern>
    </defs>
    <g mask="url(#edge)" stroke="#c5ccd7" stroke-width=".8" stroke-linejoin="round">${tiles.join("")}</g>
    <g transform="translate(320 130)" stroke-linejoin="round">
      <path d="M-81 0v124L0 166l81-42V0M0 42v124" fill="none" stroke="#477bff" stroke-dasharray="3 4"/>
      <path fill="#2761ff" fill-opacity=".14" stroke="#2761ff" d="M-81 124 0 82 81 124 0 166Z"/>
      <path fill="#1648da" d="M-81 0 0 42v84l-81-42Z"/>
      <path fill="url(#lines)" d="M-81 0 0 42v84l-81-42Z"/>
      <path fill="#0632b7" d="M81 0 0 42v84l81-42Z"/>
      <path fill="url(#blue)" d="M-81 0 0-42 81 0 0 42Z"/>
      <path stroke="white" stroke-opacity=".65" fill="none" d="M-81 0 0 42 81 0M0 42v84"/>
      <g fill="white" transform="matrix(1 .52 -1 .52 0 0)">
        <path d="M-2-22-22 4h14l-12 15h18zM3-19v38h18L10 4h12z"/>
      </g>
    </g>
  </svg>`
}

export function icon(name: string) {
  const shapes: Record<string,string> = {
    invoice: '<path d="M7 3h14v21l-3.5-2.5L14 24l-3.5-2.5L7 24zM10 8h8m-8 4h4m-4 5h8"/><path opacity=".24" fill="currentColor" stroke="none" d="M7 3h14v5H7z"/>',
    focus: '<circle cx="14" cy="15" r="9.5"/><path d="M11 2h6m-3 0v3m7 3 2-2M14 10v5l-3 3"/><path fill="currentColor" opacity=".25" stroke="none" d="M14 15V6a9 9 0 0 1 9 9z"/>',
    palette: '<path d="M4 18V5h7v13a3.5 3.5 0 1 1-7 0Zm7-6 7-7 5 5-11 11H8m9-5h7v7H8M4 10h7"/><circle cx="7.5" cy="18" r=".8" fill="currentColor"/>',
  }
  return `<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${shapes[name] ?? '<path d="m14 3 11 6v11l-11 6-11-6V9zm0 12L3 9m11 6 11-6M14 15v11"/>'}</svg>`
}
