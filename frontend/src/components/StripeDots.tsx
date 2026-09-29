export default function StripeDots({ count, max }: { count: number; max: number }) {
  if (max <= 0) return null
  return (
    <span className="stripeDots" role="img" aria-label={`${count} de ${max} tiras`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={i < count ? 'is-on' : undefined} />
      ))}
    </span>
  )
}
