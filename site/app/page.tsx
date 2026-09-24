import Link from "next/link";

export default function Home() {
  return (
    <div className="text-sm">
      <h1 className="mb-3 text-xl font-bold">Countries</h1>
      <ul className="list-disc pl-5">
        <li>
          <Link href="/countries/hungary" className="text-[var(--accent)] hover:underline">Hungary</Link>
        </li>
      </ul>
    </div>
  );
}
