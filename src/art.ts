const paths: Record<string, string> = {
  wallet: 'M20 8H4a2 2 0 0 1 0-4h14v4M2 6v12a2 2 0 0 0 2 2h16V8m0 4h-5v4h5',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-8 10 0 20 8-10 0-20',
  down: 'm6 9 6 6 6-6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  out: 'M6 18 18 6M7 6h11v11',
  external: 'M14 3h7v7m0-7L10 14M10 5H4v15h15v-6',
  refresh: 'M20 4v6h-6m6 0a8 8 0 1 0-1 7',
  shield: 'M12 2q5 3 9 3c0 10-3 14-9 17C6 19 3 15 3 5q4 0 9-3M8 12l3 3 5-6',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  check: 'm5 12 4 4L19 6',
  receipt: 'M5 3h14v18l-4-2-3 2-3-2-4 2zm4 5h6m-6 5h5',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
}
export const icon = (name: string) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[name] +
  '"/></svg>'
export function art() {
  document
    .querySelectorAll<HTMLElement>('i[data-icon]')
    .forEach((i) => (i.innerHTML = icon(i.dataset.icon!)))
  document.querySelector('#waves')!.innerHTML =
    Array.from(
      { length: 42 },
      (_, j) =>
        '<path d="M-30 ' +
        (225 + j * 4) +
        ' C230 ' +
        (340 + j * 4) +
        ' 300 ' +
        (20 + j * 6) +
        ' 474 ' +
        (104 + j * 3) +
        ' S670 ' +
        (24 + j * 4) +
        ' 730 ' +
        (6 + j * 5) +
        '" fill="none" stroke="white" stroke-width=".9" opacity="' +
        (0.06 + j * 0.005) +
        '"/>',
    ).join('') +
    '<g transform="translate(495 153) rotate(13)" fill="#b7e4ff" fill-opacity=".07" stroke="#d6edff" stroke-opacity=".34"><path stroke-width="3" d="M0-76Q40-55 65-55V-6Q63 51 0 83Q-63 51-65-6V-55Q-40-55 0-76Z"/><path d="M0-64Q34-46 55-46V-6Q53 42 0 71Q-53 42-55-6V-46Q-34-46 0-64Z"/><path stroke-linejoin="round" fill="none" stroke-linecap="round" stroke-width="11" d="M-27-2-8 17 30-23"/></g>'
}
