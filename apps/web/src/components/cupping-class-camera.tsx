"use client";

/**
 * Câmera de quem conduz, ao vivo, num canto do telão. Quando o telão é
 * compartilhado no Meet, a turma vê o conteúdo e o José ao mesmo tempo.
 * Os controles aparecem ao passar o mouse; as escolhas ficam no navegador.
 */
import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff } from "lucide-react";

type Size = "s" | "m" | "l";
type Prefs = { size: Size; round: boolean; left: boolean; who: 0 | 1 };
const WHO = [{ name: "José Rezende", role: "Q-Grader · conduz a aula" }, { name: "Maikon", role: "Barista · extração e preparo" }] as const;
const WIDTH: Record<Size, string> = { s: "11vw", m: "17vw", l: "30vw" };
const KEY = "bbos-aula-camera";

function readPrefs(): Prefs {
  try { return { size: "m", round: false, left: false, who: 0, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return { size: "m", round: false, left: false, who: 0 }; }
}

export function CameraBubble({ host }: { host?: string }) {
  const [on, setOn] = useState(false);
  const [error, setError] = useState("");
  const [prefs, setPrefs] = useState<Prefs>({ size: "m", round: false, left: false, who: 0 });
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  useEffect(() => { setPrefs(readPrefs()); }, []);
  // Etapas conduzidas pelo Maikon trocam o nome sozinhas.
  useEffect(() => { if (host) setPrefs((p) => ({ ...p, who: host === "Maikon" ? 1 : 0 })); }, [host]);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* sem armazenamento: segue sem lembrar */ } }, [prefs]);
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);

  const start = async () => {
    try {
      setError("");
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false });
      stream.current = s;
      setOn(true);
      requestAnimationFrame(() => { if (video.current) video.current.srcObject = s; });
    } catch (e) {
      setError(e instanceof Error && e.name === "NotAllowedError" ? "Permita a câmera no navegador." : "Câmera ocupada ou não encontrada.");
    }
  };
  const stop = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setOn(false); };
  const set = (p: Partial<Prefs>) => setPrefs((cur) => ({ ...cur, ...p }));
  const who = WHO[prefs.who];

  if (!on) {
    return (
      <div className="fixed bottom-4 left-4 z-[1001] flex items-center gap-2 opacity-30 transition hover:opacity-100">
        <button onClick={() => void start()} className="inline-flex items-center gap-1.5 rounded-xl bg-white/90 px-3 py-2 text-sm font-bold shadow"><Camera size={16} />Ligar câmera</button>
        {error && <span className="rounded-lg bg-[#fff] px-2 py-1 text-xs text-[#aa0808] shadow">{error}</span>}
      </div>
    );
  }
  return (
    <div className={`group fixed bottom-[6vh] z-[1001] ${prefs.left ? "left-[1.5vw]" : "right-[1.5vw]"}`} style={{ width: WIDTH[prefs.size], transition: "width .35s" }}>
      <div className={`relative overflow-hidden border-[3px] border-white bg-black shadow-[0_1vw_3vw_rgba(0,0,0,.3)] ${prefs.round ? "aspect-square rounded-full" : "aspect-[4/3] rounded-[1.2vw]"}`}>
        <video ref={video} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />
        <span className="absolute left-[.7vw] top-[.7vw] rounded-full bg-[#bb0000] px-[.6vw] py-[.15vw] text-[.75vw] font-extrabold text-white">● AO VIVO</span>
        <div className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-[.8vw] pb-[.6vw] pt-[1.4vw] text-white ${prefs.round ? "text-center" : ""}`}>
          <b className="block text-[1.05vw] leading-tight">{who.name}</b>
          {prefs.size !== "s" && <small className="block text-[.8vw] opacity-85">{who.role}</small>}
        </div>
      </div>
      <div className="absolute -top-11 right-0 flex gap-1 opacity-0 transition group-hover:opacity-100">
        {(["s", "m", "l"] as const).map((s) => <button key={s} onClick={() => set({ size: s })} className={`rounded-lg px-2 py-1 text-xs font-bold shadow ${prefs.size === s ? "bg-[#1d2d3e] text-white" : "bg-[#fff]"}`}>{s === "s" ? "P" : s === "m" ? "M" : "G"}</button>)}
        <button onClick={() => set({ round: !prefs.round })} className="rounded-lg bg-[#fff] px-2 py-1 text-xs font-bold shadow">{prefs.round ? "▢" : "◯"}</button>
        <button onClick={() => set({ left: !prefs.left })} className="rounded-lg bg-[#fff] px-2 py-1 text-xs font-bold shadow">⇄</button>
        <button onClick={() => set({ who: prefs.who === 0 ? 1 : 0 })} className="rounded-lg bg-[#fff] px-2 py-1 text-xs font-bold shadow">{prefs.who === 0 ? "Maikon" : "José"}</button>
        <button onClick={stop} className="rounded-lg bg-[#fff] px-2 py-1 shadow" aria-label="Desligar câmera"><CameraOff size={14} /></button>
      </div>
    </div>
  );
}
