import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { loadStorefrontImages } from "@/lib/storefront-images";
import { AddToCartButton, CartButton, StorefrontCartProvider } from "../../StorefrontCart";
import { geishaProduct } from "../../geisha";
import styles from "./geisha.module.css";

export const revalidate = 300;
export const metadata: Metadata = {
  title: "Geisha · Raros · 250 g",
  description: "Geisha da linha Raros da Bispo. Do Panamá à Fazenda Santa Mônica, em Ibiraci, e a Londrina. Edição especial de 250 g por R$ 80,00.",
  alternates: { canonical: "/loja/cafes/geisha" },
};

export default async function GeishaPage() {
  const images = await loadStorefrontImages();
  const image = images.Geisha?.primary ?? null;
  const product = { ...geishaProduct, image };
  return (
    <StorefrontCartProvider>
      <main className={styles.page}>
        <header className={styles.header}>
          <Link href="/loja" aria-label="Bispo Coffees — loja">
            <Image src="/brand/logo/bispo-logo-official-transparent.png" width={176} height={58} alt="Bispo Coffees" priority />
          </Link>
          <nav aria-label="Navegação do Geisha"><Link href="/loja#camada-raros">Voltar aos Raros</Link><CartButton /></nav>
        </header>
        <section className={styles.hero} aria-labelledby="geisha-title">
          <div className={styles.photo} data-photo-slot="product-geisha">
            {image ? <img src={image} alt="Pacote do café Bispo Geisha, linha Raros, 250 g" /> : (
              <div className={styles.placeholder} role="img" aria-label="Espaço reservado para a foto do pacote Geisha">
                <span>BISPO · RAROS</span><strong>Geisha</strong><span>250 g</span><small>Foto do pacote em breve</small>
              </div>
            )}
          </div>
          <div className={styles.intro}>
            <p className={styles.eyebrow}>BISPO RAROS · EDIÇÃO ESPECIAL</p>
            <h1 id="geisha-title">Geisha</h1>
            <h2>Uma raridade que atravessa fronteiras.</h2>
            <p>{product.story.promise}</p>
            <p className={styles.origin}>Fazenda Santa Mônica · Ibiraci, Minas Gerais</p>
            <div className={styles.purchase}><strong>{product.price}</strong><span>{product.weight} · em grãos</span></div>
            <AddToCartButton product={product}>Adicionar à sacola →</AddToCartButton>
          </div>
        </section>
        <section className={styles.history} aria-labelledby="geisha-history">
          <p className={styles.eyebrow}>DA ORIGEM À BISPO</p>
          <h2 id="geisha-history">Uma história que merece ser contada antes do primeiro gole.</h2>
          <p>Antes de conquistar o mundo pelo Panamá, o Geisha começou sua trajetória nas florestas da Etiópia. Material coletado na década de 1930 passou por centros de pesquisa até chegar ao CATIE, na Costa Rica, em 1953. Na década seguinte, a variedade foi distribuída no Panamá.</p>
          <p>Nas montanhas de Boquete, a Hacienda La Esmeralda se tornou protagonista dessa trajetória. Em 2004, o Geisha da família Peterson venceu o Best of Panama, um marco para a variedade e para os cafés especiais.</p>
          <p>O Geisha desta edição tem seu próprio caminho. Em 2022, saiu da Finca Esmeralda, no Panamá, e chegou à Fazenda Santa Mônica, em Ibiraci, Minas Gerais. Ali, sua história ganhou um capítulo brasileiro.</p>
          <p>Em dezembro de 2026, chegou a Londrina e à Bispo como uma raridade — uma edição especial que agora integra a nossa linha Raros.</p>
          <p>Torra desenvolvida em nossa unidade em Londrina, com cuidado para preservar as melhores características deste café.</p>
          <ol className={styles.route} aria-label="Trajetória do Geisha desta edição">
            <li><span>2022</span><strong>Panamá</strong><p>Finca Esmeralda</p></li>
            <li><span>O capítulo brasileiro</span><strong>Ibiraci · MG</strong><p>Fazenda Santa Mônica</p></li>
            <li><span>Dezembro de 2026</span><strong>Londrina · PR</strong><p>Bispo Coffees · linha Raros</p></li>
          </ol>
          <details className={styles.sources}><summary>Conheça a história da variedade</summary><p><a href="https://haciendaesmeralda.com/our-story/" target="_blank" rel="noopener noreferrer">Hacienda La Esmeralda</a> · <a href="https://varieties.worldcoffeeresearch.org/varieties/geisha-Panama" target="_blank" rel="noopener noreferrer">World Coffee Research</a></p><p>O percurso desta edição, de 2022 a dezembro de 2026, é contado pela Bispo.</p></details>
        </section>
        <footer className={styles.footer}><Link href="/loja#camada-raros">← Conhecer os outros cafés da linha Raros</Link><span>Bispo Coffees · Londrina, Paraná</span></footer>
      </main>
    </StorefrontCartProvider>
  );
}
