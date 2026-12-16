import { BISPO_WHATSAPP_LABEL, bispoWhatsappUrl } from "@/lib/bispo-contact";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Search } from "lucide-react";
import {
  AddToCartButton,
  CartButton,
  StorefrontCartProvider,
} from "../../StorefrontCart";
import base from "../[slug]/microlot.module.css";
import styles from "./geisha.module.css";
import {
  geishaFacts,
  geishaProduct,
  geishaRoute,
  geishaStops,
} from "../../geisha-story";

export const metadata: Metadata = {
  title: "Geisha · Fazenda Santa Mônica",
  description: geishaProduct.story.promise,
  alternates: { canonical: "/loja/cafes/geisha" },
  openGraph: {
    title: "A viagem da sementinha Geisha · Bispo Raros",
    description: geishaProduct.story.promise,
    url: "/loja/cafes/geisha",
  },
};

const cartProduct = {
  id: geishaProduct.id,
  name: geishaProduct.name,
  line: geishaProduct.line,
  notes: geishaProduct.notes,
  priceCents: geishaProduct.priceCents,
  weightGrams: geishaProduct.weightGrams,
  image: geishaProduct.image,
  story: geishaProduct.story,
};

export default function GeishaPage() {
  return (
    <StorefrontCartProvider>
      <main className={`${base.page} ${styles.page}`}>
        <div className={base.commerceBar}>
          Frete grátis Sul + Sudeste em compras a partir de R$ 270
        </div>
        <header className={base.header}>
          <Link href="/loja" className={base.brand} aria-label="Bispo Coffees — loja">
            <Image
              src="/brand/logo/bispo-logo-official-transparent.png"
              width={176}
              height={58}
              alt="Bispo Coffees"
              priority
            />
          </Link>
          <nav aria-label="Navegação do Geisha">
            <a href="#historia">História</a>
            <a href="#viagem">Viagem</a>
            <a href="#preparo">Preparo</a>
          </nav>
          <div className={base.actions}>
            <Link href="/loja#cafes" aria-label="Buscar cafés">
              <Search />
            </Link>
            <CartButton />
          </div>
        </header>

        <section className={styles.hero}>
          <div className={styles.heroVisual}>
            <Link href="/loja#camada-raros" className={base.back}>
              <ArrowLeft /> Voltar aos cafés
            </Link>
            <div className={styles.packageStage}>
              <span className={styles.edition}>EDIÇÃO LIMITADA · POUCOS QUILOS</span>
              {geishaProduct.image ? (
                <Image
                  className={styles.packagePhoto}
                  src={geishaProduct.image}
                  width={1200}
                  height={1800}
                  sizes="(max-width: 600px) 196px, 260px"
                  alt="Embalagem do Café Geisha Bispo, 250 g"
                  priority
                />
              ) : null}
              <p>Café Geisha · torra clara · 250 g.</p>
            </div>
          </div>
          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}>Bispo Raros · Fazenda Santa Mônica</span>
            <h1>
              Geisha
            </h1>
            <p className={styles.subtitle}>A viagem da sementinha, da Etiópia até Londrina</p>
            <p className={styles.promise}>{geishaProduct.story.promise}</p>
            <p className={styles.notes}>
              <small>Na xícara</small>
              Floral · jasmim do começo ao fim · frutas vermelhas · corpo sedoso
            </p>
            <div className={styles.facts}>
              {geishaFacts.map((fact) => (
                <span key={fact.label}>
                  {fact.label}
                  <b>{fact.value}</b>
                </span>
              ))}
            </div>
            <div className={styles.buyBox}>
              <div>
                <strong>{geishaProduct.price}</strong>
                <span>· {geishaProduct.weight}</span>
              </div>
              <AddToCartButton product={cartProduct} className={styles.buy}>
                Adicionar à sacola
              </AddToCartButton>
              <small>Lote de poucos quilos · quando acabar, só na próxima safra</small>
            </div>
          </div>
        </section>

        <section id="viagem" className={styles.route} aria-label="Mapa da viagem">
          <small>O mapa da viagem</small>
          <ol>
            {geishaRoute.map((stop, index) => (
              <li key={stop.place} className={index === geishaRoute.length - 1 ? styles.routeEnd : undefined}>
                <i aria-hidden="true" />
                <b>{stop.place}</b>
                <span>{stop.when}</span>
              </li>
            ))}
          </ol>
        </section>

        <section id="historia" className={styles.story}>
          <header className={styles.storyHead}>
            <small>Uma história em sete paradas</small>
            <h2>A viagem da sementinha Geisha</h2>
          </header>
          {geishaStops.map((stop, index) => (
            <article key={stop.title} className={styles.stop}>
              <span className={styles.num}>{index + 1}</span>
              <div>
                <small>{stop.place}</small>
                <h3>{stop.title}</h3>
                {stop.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
                {stop.steps ? (
                  <ul>
                    {stop.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                ) : null}
                {stop.quote ? <blockquote>{stop.quote}</blockquote> : null}
                {stop.note ? <aside>{stop.note}</aside> : null}
              </div>
            </article>
          ))}
        </section>

        <section id="preparo" className={styles.brew}>
          <small>Como aproveitar</small>
          <div>
            <p><b>Filtrado</b>V60, Kalita ou Chemex, para sentir as flores.</p>
            <p><b>92 °C</b>Água quente, mas sem ferver.</p>
            <p><b>Sem açúcar</b>Pelo menos nos primeiros goles.</p>
            <p><b>Sem pressa</b>Deixe esfriar um pouco: o Geisha se abre a cada minuto.</p>
          </div>
          <p className={styles.sources}>
            Fatos históricos: Wikipedia (Geisha coffee), Coffee Review, Sprudge e
            Global Coffee Report (Best of Panama 2025) e Forbes Agro (ago/2025).
          </p>
        </section>

        <footer className={base.footer}>
          <Image
            src="/brand/logo/bispo-logo-official-transparent.png"
            width={150}
            height={50}
            alt="Bispo Coffees"
          />
          <p>Sourcing Brazilian Coffees for the World.</p>
          <a
            href={bispoWhatsappUrl("Olá! Vim pela página do Geisha e tenho uma dúvida.")}
            target="_blank"
            rel="noopener noreferrer"
          >
            Dúvidas? Fale conosco no WhatsApp {BISPO_WHATSAPP_LABEL}
          </a>
          <Link href="/loja">Voltar à loja</Link>
        </footer>

        <div className={base.stickyBuy}>
          <div>
            <span>
              {geishaProduct.name} · {geishaProduct.weight}
            </span>
            <strong>{geishaProduct.price}</strong>
          </div>
          <AddToCartButton product={cartProduct} className={base.stickyButton}>
            Adicionar à sacola →
          </AddToCartButton>
        </div>
      </main>
    </StorefrontCartProvider>
  );
}
