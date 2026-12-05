"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Check, LoaderCircle, LockKeyhole, Mail } from "lucide-react";
import { getApiBaseUrl } from "@/lib/api-url";
import { BispoSeal } from "@/components/bispo-seal";

const API = `${getApiBaseUrl()}/auth/password`;

type LinkInfo = { purpose: "INVITE" | "RESET"; name: string; email: string; roleLabel: string | null; expiresAt: string };

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${API}/${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof payload.message === "string" ? payload.message : "Não foi possível concluir.");
  return payload as T;
}

/** Mesmas regras da API: 8 caracteres, letras e número. */
function rules(password: string) {
  return [
    { ok: password.length >= 8, label: "8 caracteres ou mais" },
    { ok: /[A-Za-zÀ-ÿ]/.test(password), label: "letras" },
    { ok: /\d/.test(password), label: "pelo menos um número" },
  ];
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f7f7] px-4 py-10 text-[#1d1d1b]">
      <div className="w-full max-w-[440px]">
        <div className="flex items-center gap-3 rounded-t-[4px] bg-[#1d1d1b] px-6 py-4 text-[#ffffff]">
          <BispoSeal className="size-10" />
          <div>
            <p className="text-[13px] font-semibold tracking-[0.18em]">BISPO</p>
            <p className="text-[11px] text-[#c9cdd1]">BBOS · Sistema de gestão</p>
          </div>
        </div>
        <div className="rounded-b-[4px] border border-t-0 border-[#d9d9d9] bg-[#ffffff] px-6 py-7">{children}</div>
        <p className="mt-4 text-center text-[11px] text-[#6a6d70]">A Bispo nunca pede sua senha por e-mail ou telefone.</p>
      </div>
    </main>
  );
}

const field = "mt-1.5 flex items-center gap-2.5 rounded-[4px] border border-[#89919a] bg-[#ffffff] px-3 py-2.5 focus-within:border-[#0a6ed1] focus-within:ring-1 focus-within:ring-[#0a6ed1]";
const primary = "flex w-full items-center justify-center gap-2 rounded-[4px] bg-[#0a6ed1] py-3 text-[14px] font-semibold text-[#ffffff] hover:bg-[#0854a0] disabled:opacity-60";

function SetPassword({ token }: { token: string }) {
  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    post<LinkInfo>("inspect", { token }).then(setInfo).catch((cause) => setError(cause.message));
  }, [token]);

  const checks = rules(password);
  const valid = checks.every((rule) => rule.ok) && password === confirm;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError("");
    try {
      const result = await post<{ email: string }>("set", { token, password });
      setDone(result.email);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar a senha.");
    } finally {
      setBusy(false);
    }
  };

  if (done)
    return (
      <Shell>
        <span className="grid size-10 place-items-center rounded-full bg-[#e6f2ea] text-[#107e3e]"><Check size={20} strokeWidth={3} /></span>
        <h1 className="mt-4 text-[22px] font-semibold">Senha criada.</h1>
        <p className="mt-2 text-[14px] text-[#6a6d70]">Entre com <b className="text-[#1d1d1b]">{done}</b> e a senha que você acabou de criar.</p>
        <Link href={`/login?email=${encodeURIComponent(done)}`} className={`${primary} mt-6`}>Entrar no BBOS <ArrowRight size={16} /></Link>
      </Shell>
    );

  if (error && !info)
    return (
      <Shell>
        <h1 className="text-[22px] font-semibold">Link expirado ou já usado</h1>
        <p className="mt-2 text-[14px] text-[#6a6d70]">{error}</p>
        <Link href="/definir-senha" className={`${primary} mt-6`}>Receber um novo link</Link>
      </Shell>
    );

  if (!info)
    return (
      <Shell>
        <p className="flex items-center gap-2 text-[14px] text-[#6a6d70]"><LoaderCircle size={16} className="animate-spin" /> Conferindo o link…</p>
      </Shell>
    );

  return (
    <Shell>
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6a6d70]">{info.purpose === "INVITE" ? "Convite de acesso" : "Troca de senha"}</p>
      <h1 className="mt-1.5 text-[22px] font-semibold leading-tight">{info.purpose === "INVITE" ? `${info.name.split(" ")[0]}, crie sua senha` : "Crie uma nova senha"}</h1>
      <p className="mt-2 text-[13px] text-[#6a6d70]">
        Acesso de <b className="text-[#1d1d1b]">{info.email}</b>{info.roleLabel ? ` · ${info.roleLabel}` : ""}. Só você vai saber esta senha.
      </p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <label className="block text-[13px] font-semibold">
          Nova senha
          <span className={field}><LockKeyhole size={16} className="text-[#6a6d70]" /><input type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-transparent text-[14px] font-normal outline-none" /></span>
        </label>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
          {checks.map((rule) => (
            <li key={rule.label} className={rule.ok ? "text-[#107e3e]" : "text-[#6a6d70]"}>{rule.ok ? "✓" : "○"} {rule.label}</li>
          ))}
        </ul>
        <label className="block text-[13px] font-semibold">
          Repita a senha
          <span className={field}><LockKeyhole size={16} className="text-[#6a6d70]" /><input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} className="w-full bg-transparent text-[14px] font-normal outline-none" /></span>
        </label>
        {confirm && password !== confirm && <p className="text-[12px] text-[#bb0000]">As senhas não são iguais.</p>}
        {error && <p role="alert" className="text-[13px] text-[#bb0000]">{error}</p>}
        <button type="submit" disabled={!valid || busy} className={primary}>
          {busy ? <LoaderCircle size={16} className="animate-spin" /> : null}
          {info.purpose === "INVITE" ? "Criar senha e entrar" : "Salvar nova senha"}
        </button>
      </form>
    </Shell>
  );
}

function Forgot({ initialEmail }: { initialEmail: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    await post("forgot", { email: email.trim() }).catch(() => undefined);
    setBusy(false);
    setSent(true);
  };

  return (
    <Shell>
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6a6d70]">Esqueci minha senha</p>
      <h1 className="mt-1.5 text-[22px] font-semibold leading-tight">{sent ? "Confira seu e-mail" : "Receba um link para criar uma nova senha"}</h1>
      {sent ? (
        <>
          <p className="mt-3 text-[14px] text-[#6a6d70]">Se <b className="text-[#1d1d1b]">{email.trim()}</b> tiver acesso ao BBOS, o link chega em alguns minutos. Ele vale por 1 hora. Olhe também a caixa de spam.</p>
          <Link href="/login" className={`${primary} mt-6`}>Voltar para o login</Link>
        </>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-[13px] font-semibold">
            E-mail de acesso
            <span className={field}><Mail size={16} className="text-[#6a6d70]" /><input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-transparent text-[14px] font-normal outline-none" /></span>
          </label>
          <button type="submit" disabled={busy} className={primary}>
            {busy ? <LoaderCircle size={16} className="animate-spin" /> : null} Enviar link
          </button>
          <Link href="/login" className="block text-center text-[13px] font-semibold text-[#0a6ed1]">Voltar para o login</Link>
        </form>
      )}
    </Shell>
  );
}

function PasswordPage() {
  const params = useSearchParams();
  const token = params.get("token");
  return token ? <SetPassword token={token} /> : <Forgot initialEmail={params.get("email") ?? ""} />;
}

export default function DefinirSenhaPage() {
  return (
    <Suspense fallback={null}>
      <PasswordPage />
    </Suspense>
  );
}
