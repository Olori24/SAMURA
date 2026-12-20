import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, AudioWaveform } from "lucide-react";

export const metadata: Metadata = {
  title: "In memory of Samurat Akande: SAMURA AI",
  description:
    "SAMURA AI is dedicated to the memory of Samurat Akande, the late mother of Bolaji Waliu Akande. A quiet room inside the work, kept with gratitude.",
};

// Her photograph, supplied by Bolaji, served from portrait.jpg/route.ts.

const vows = [
  {
    numeral: "I",
    title: "Build honestly",
    text: "No borrowed glory. No invented proof. If SAMURA cannot do a thing yet, this house will say so plainly and keep building until it can.",
  },
  {
    numeral: "II",
    title: "Serve people first",
    text: "Intelligence is only worth the name when it lifts a real person, a real family, a real business trying to stand.",
  },
  {
    numeral: "III",
    title: "Finish the work",
    text: "Grief does not get the final word here. Every release is another brick laid carefully, in her honour, for people she will never meet.",
  },
];

function Ornament() {
  return (
    <span className="samura-memorial-ornament" aria-hidden="true">
      <span />
      <i />
      <span />
    </span>
  );
}

function Candle({ small = false }: { small?: boolean }) {
  return (
    <div
      className={small ? "samura-candle samura-candle-small" : "samura-candle"}
      aria-hidden="true"
    >
      <span className="samura-candle-flame" />
      <span className="samura-candle-body" />
      <span className="samura-candle-glow" />
    </div>
  );
}

export default function MemorialPage() {
  return (
    <main className="samura-memorial">
      <a className="samura-skip" href="#memorial-content">
        Skip to content
      </a>
      <header className="samura-landing-nav">
        <Link href="/" className="samura-landing-brand" aria-label="SAMURA AI home">
          <span className="samura-landing-mark">
            <AudioWaveform size={20} aria-hidden="true" />
          </span>
          <span>SAMURA</span>
        </Link>
        <nav aria-label="Primary">
          <Link href="/">
            <ArrowLeft size={15} aria-hidden="true" /> Home
          </Link>
          <Link href="/chat" className="samura-landing-nav-cta">
            Start chat <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </nav>
      </header>

      <div id="memorial-content">
        <section className="samura-memorial-hero" aria-labelledby="memorial-title">
          <div className="samura-memorial-hero-copy">
            <p className="samura-eyebrow samura-memorial-eyebrow">
              In loving memory
            </p>
            <p className="samura-memorial-for">For my mother.</p>
            <h1 id="memorial-title">
              Samurat <em>Akande</em>
            </h1>
            <Ornament />
            <p className="samura-memorial-lede">
              She is not here to see this work take shape. So this room stays
              inside it, quiet and lit, where her son can come back and remember
              why he started.
            </p>
            <p className="samura-memorial-dedication">
              SAMURA AI is dedicated to her memory.
            </p>
          </div>

          <figure className="samura-memorial-portrait samura-memorial-note-figure">
            <div className="samura-banknote">
              <span className="samura-banknote-corner samura-banknote-corner-tl" aria-hidden="true" />
              <span className="samura-banknote-corner samura-banknote-corner-tr" aria-hidden="true" />
              <span className="samura-banknote-corner samura-banknote-corner-bl" aria-hidden="true" />
              <span className="samura-banknote-corner samura-banknote-corner-br" aria-hidden="true" />
              <span className="samura-banknote-thread" aria-hidden="true" />
              <span className="samura-banknote-watermark" aria-hidden="true">
                SA
              </span>
              <p className="samura-banknote-top" aria-hidden="true">
                <span>SAMURA</span>
                <span>Memorial edition</span>
              </p>
              <p className="samura-banknote-inscription" aria-hidden="true">
                In loving memory
              </p>
              <div className="samura-banknote-oval">
                <Image
                  src="/memorial/portrait.jpg"
                  alt="Samurat Akande"
                  width={960}
                  height={1280}
                  priority
                  className="samura-memorial-photo samura-banknote-photo"
                />
                <span className="samura-banknote-engraving" aria-hidden="true" />
                <span className="samura-memorial-arch-shine" aria-hidden="true" />
              </div>
              <span className="samura-banknote-seal" aria-hidden="true">
                SA
              </span>
              <p className="samura-banknote-microtext" aria-hidden="true">
                Samurat Akande · Samura · In loving memory · Samurat Akande ·
                Samura · In loving memory
              </p>
            </div>
            <figcaption>
              <strong>Samurat Akande</strong>
              <span>Beloved mother of Bolaji Waliu Akande</span>
            </figcaption>
          </figure>
        </section>

        <section className="samura-memorial-letter" aria-label="A letter from Bolaji">
          <div className="samura-memorial-letter-head">
            <p className="samura-eyebrow samura-memorial-eyebrow">A letter</p>
            <Ornament />
          </div>
          <p>
            Mum, I have built many things on screens late into the night, and
            more than once I have wished I could turn the phone around and
            show you. Look, I would say. It is working. Your son is still
            standing.
          </p>
          <p>
            You will not read these words. I know that. But a house should
            remember the hands that raised the builder. SAMURA will carry
            your memory in the only way I know how to honour you now, by
            doing work that is honest, useful and finished with care.
          </p>
          <p>
            When the road is slow and the results have not yet come, I come
            back here. Not to grieve louder, but to stand straighter. What
            you poured into me did not end with you. It is still working.
          </p>
          <p className="samura-memorial-sign">
            With love and gratitude, always.
            <span>Bolaji Waliu Akande</span>
          </p>
        </section>

        <section className="samura-memorial-vows" aria-labelledby="memorial-vows-title">
          <p className="samura-eyebrow samura-memorial-eyebrow">The vow inside the work</p>
          <h2 id="memorial-vows-title">Her memory sets the standard.</h2>
          <div className="samura-memorial-vow-grid">
            {vows.map((vow) => (
              <article key={vow.title}>
                <span className="samura-memorial-numeral" aria-hidden="true">
                  {vow.numeral}
                </span>
                <h3>{vow.title}</h3>
                <p>{vow.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="samura-memorial-close" aria-label="Closing">
          <Candle small />
          <p>
            Rest well, Mum. The light you left in this house is still on.
          </p>
          <Ornament />
          <div className="samura-hero-actions">
            <Link href="/chat" className="samura-primary-cta samura-memorial-cta">
              Enter SAMURA <ArrowRight size={17} aria-hidden="true" />
            </Link>
            <Link href="/" className="samura-secondary-cta">
              Return home
            </Link>
          </div>
        </section>
      </div>

      <footer className="samura-landing-footer">
        <span>SAMURA AI. Dedicated to the memory of Samurat Akande, my late mother.</span>
        <nav aria-label="Footer">
          <Link href="/">Home</Link>
          <Link href="/studio">Studio</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
      </footer>
    </main>
  );
}
