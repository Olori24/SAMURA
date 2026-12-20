import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function CurrencyNote({ priority = false }: { priority?: boolean }) {
  return (
    <figure className="samura-currency-note">
      <div className="samura-currency-note-frame">
        <Image
          src="/memorial/currency-note.jpg"
          alt="Commemorative currency note artwork honouring Samurat Akande, 1969 to 2024, a woman of virtue and strength"
          width={1536}
          height={1024}
          priority={priority}
          sizes="(max-width: 767px) 94vw, (max-width: 1200px) 52vw, 680px"
          className="samura-currency-note-image"
        />
        <span className="samura-currency-note-shine" aria-hidden="true" />
      </div>
      <figcaption>
        <span>
          <strong>Samurat Akande</strong>
          <small>1969 to 2024 · A woman of virtue and strength</small>
        </span>
        <Link href="/memorial">
          Enter the memorial <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </figcaption>
      <p className="samura-currency-note-legal">
        Commemorative memorial artwork. Not legal tender.
      </p>
    </figure>
  );
}
