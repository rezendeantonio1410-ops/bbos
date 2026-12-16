import { permanentRedirect } from "next/navigation";

/** Endereço curto usado nas mensagens: leva à página do Geisha. */
export default function GeishaShortLink() {
  permanentRedirect("/loja/cafes/geisha");
}
