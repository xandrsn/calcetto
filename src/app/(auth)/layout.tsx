import { ChalkPitch } from "./chalk-pitch";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh lg:grid lg:grid-cols-[1.1fr_1fr]">
      <aside className="hidden lg:flex relative flex-col justify-end p-12 border-r border-line overflow-hidden">
        <ChalkPitch className="absolute inset-x-12 top-12 bottom-48" />
        <p className="relative font-display text-[44px] leading-[1.02] font-semibold max-w-[14ch]">Ficha, alinea y fastidia a tus amigos.</p>
        <p className="relative mt-3 text-muted max-w-[44ch]">Fantasy de LaLiga para una liga privada: plantilla de 16, capitán, quiniela, apuestas y cartas para la jornada.</p>
      </aside>
      <div className="min-h-dvh lg:min-h-0 grid place-items-center px-5 py-10">
        <div className="w-full max-w-[380px]">{children}</div>
      </div>
    </main>
  );
}
