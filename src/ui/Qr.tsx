import QRCode from 'qrcode'

export function Qr({ text, label }: { text: string; label: string }) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' })
  let path = ''
  for (let y = 0; y < modules.size; y++)
    for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) path += `M${x} ${y}h1v1h-1z`
  const size = modules.size + 8
  return (
    <svg className="qrcode" viewBox={`-4 -4 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label={label}>
      <path fill="#fff" d={`M-4-4h${size}v${size}h-${size}z`} />
      <path d={path} />
    </svg>
  )
}
