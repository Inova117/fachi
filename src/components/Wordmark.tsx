export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-baseline font-display text-2xl font-extrabold tracking-tight text-bone ${className}`}>
      fachi
      <span className="ml-0.5 inline-block size-2 rounded-full bg-blood" aria-hidden />
    </span>
  );
}
