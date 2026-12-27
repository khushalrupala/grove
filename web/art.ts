// Deterministic silhouette illustration. No remote images, tracking or web fonts.
export function landscape() {
  let state = 52
  const next = () => (state = (state * 16807) % 2147483647) / 2147483647
  const ridges = [
    { color: "#c7d4b0", level: 245, slope: 90, trees: 260, height: 12 },
    { color: "#99b699", level: 296, slope: 120, trees: 200, height: 22 },
    { color: "#68947a", level: 359, slope: 182, trees: 145, height: 39 },
    { color: "#386b55", level: 413, slope: 186, trees: 95, height: 74 },
    { color: "#154937", level: 468, slope: 176, trees: 62, height: 145 },
  ]
  const layers = ridges
    .map(({ color, level, slope, trees, height }, i) => {
      const points = Array.from({ length: trees + 1 }, (_, j) => {
        const t = j / trees
        const x = t * 800
        const y = level - slope * t + Math.sin(t * 9 + i * 2) * 26 + Math.sin(t * 18 + i) * 10
        return { x, y }
      })
      const forest = points
        .map(({ x, y }) => {
          const h = height * (0.25 + next()) * (0.24 + (1.1 * x) / 800)
          const w = h * (0.27 + next() * 0.13)
          return (
            '<use href="#pine" x="' +
            (x - w / 2) +
            '" y="' +
            (y - h * 0.89) +
            '" width="' +
            w +
            '" height="' +
            h +
            '"/>'
          )
        })
        .join("")
      return (
        '<g fill="' +
        color +
        '"><path d="M0 460 L' +
        points.map(({ x, y }) => x + "," + y).join(" ") +
        ' L800 460Z"/>' +
        forest +
        "</g>"
      )
    })
    .join("")
  return (
    '<svg viewBox="0 0 800 420" preserveAspectRatio="none" aria-hidden="true">' +
    '<defs><symbol id="pine" viewBox="0 0 40 100" preserveAspectRatio="none"><path d="M20 0 11 30 16 29 6 52 12 50 3 72 9 69 0 93 18 90V100H22V90L40 93 31 69 37 72 28 50 34 52 24 29 29 30Z"/></symbol>' +
    '<linearGradient id="mist"><stop stop-color="#f5f5eb"/><stop offset=".52" stop-color="#f5f5eb" stop-opacity="0"/></linearGradient>' +
    '<filter id="paper"><feTurbulence type="fractalNoise" baseFrequency=".6" numOctaves="3" stitchTiles="stitch"/></filter></defs>' +
    '<circle fill="#f3b56f" cx="497" cy="145" r="79"/><path fill="#d6ddc5" d="M0 272 236 181 285 190 402 135 455 154 506 148 560 171 720 85 800 110V420H0Z"/>' +
    '<path fill="#b5c9ae" d="M0 288 254 181 340 162 418 185 495 214 592 176 691 136 800 155V420H0Z"/>' +
    '<path d="M310 81q9 -2 16 7 1 -9 13 -14m22 21q6 -2 12 5 3 -7 10 -9m-96 21q5 0 10 4 2 -6 9 -8" stroke="#315642" stroke-width="2" fill="none"/>' +
    layers +
    '<rect width="100%" height="100%" filter="url(#paper)" opacity=".13"/><rect width="100%" height="100%" fill="url(#mist)"/></svg>'
  )
}

export function icon(name: string) {
  const drawings: Record<string, string> = {
    invoice:
      '<path fill="#ffe9b7" d="M10 5h28v38l-7-4-7 4-7-4-7 4Z"/><path d="M16 14h15M16 21h10M16 30h15"/>',
    focus:
      '<circle cx="24" cy="25" r="17" fill="#deebbe"/><path d="M24 13v13l8 5M19 4h10M24 4v4"/>',
    palette:
      '<rect x="8" y="7" width="24" height="29" rx="4" transform="rotate(-17 20 22)" fill="#ed9773"/><rect x="16" y="10" width="24" height="30" rx="4" transform="rotate(11 28 25)" fill="#f4c3a7"/><path d="m23 30 9 2"/>',
  }
  const shape = Object.hasOwn(drawings, name)
    ? drawings[name]
    : '<path d="m17 13-11 11 11 11m14-22 11 11-11 11M27 7l-6 34"/>'
  return (
    '<svg aria-hidden="true" viewBox="0 0 48 48" width="40" height="40" stroke="currentColor" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
    shape +
    "</svg>"
  )
}
