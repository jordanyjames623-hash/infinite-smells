import Link from 'next/link';

export default function Logo() {
  return (
    <Link href="/" className="inline-flex items-center gap-3">
      <img
        src="/logo.png"
        alt="Infinite Smells"
        className="h-11 w-11 rounded-full object-cover border border-army-400/30 shadow-md"
      />
      <span className="font-display text-lg tracking-wider uppercase text-sand-50">
        Infinite Smells
      </span>
    </Link>
  );
}
