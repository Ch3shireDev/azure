const COLORS = ['#0078d4', '#50e6ff', '#ffb900', '#e3008c', '#107c10', '#8661c5']

/** Throws `count` paper bits from the middle across the whole screen. Does nothing under reduced motion. */
export function confetti(count: number) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  const layer = document.createElement('div')
  layer.className = 'confetti'
  layer.setAttribute('aria-hidden', 'true')
  document.body.append(layer)
  for (let i = 0; i < count; i++) {
    const bit = document.createElement('i')
    bit.style.background = COLORS[i % COLORS.length]
    layer.append(bit)
    const angle = Math.random() * 2 * Math.PI
    // sqrt spreads the bits evenly instead of clumping them in the middle
    const reach = Math.sqrt(Math.random())
    const x = Math.cos(angle) * reach * window.innerWidth * 0.55
    const y = Math.sin(angle) * reach * window.innerHeight * 0.5 - 60
    const size = 0.7 + Math.random() * 0.8
    const spin = Math.random() * 1080 - 540
    // jsdom has no Web Animations API
    bit.animate?.(
      [
        { transform: `translate(0, 0) scale(${size})`, opacity: 1, easing: 'ease-out' },
        { transform: `translate(${x}px, ${y}px) rotate(${spin / 2}deg) scale(${size})`, opacity: 1, offset: 0.25, easing: 'ease-in' },
        { transform: `translate(${x * 1.15}px, ${y + window.innerHeight * 0.8}px) rotate(${spin}deg) scale(${size})`, opacity: 0 },
      ],
      { duration: 1800 + Math.random() * 1000, fill: 'forwards' },
    )
  }
  setTimeout(() => layer.remove(), 2900)
}
