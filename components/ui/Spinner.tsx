export default function Spinner({ size = 20, color = 'var(--color-terracotta)' }: { size?: number; color?: string }) {
  return (
    <div
      className="border-2 border-t-transparent rounded-full animate-spin"
      style={{ width: size, height: size, borderColor: `${color} transparent transparent transparent` }}
    />
  )
}
