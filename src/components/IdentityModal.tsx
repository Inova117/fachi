"use client";

import { motion } from "framer-motion";
import { UserRound } from "lucide-react";
import type { Participant } from "@/lib/whatsappParser";

interface Props {
  participants: Participant[];
  totalMessages: number;
  onPick: (name: string) => void;
  onCancel: () => void;
}

export function IdentityModal({ participants, totalMessages, onPick, onCancel }: Props) {
  const main = participants.slice(0, 2);
  const extra = participants.length - 2;
  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/80 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="identity-title"
    >
      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", damping: 26, stiffness: 300 }}
        className="w-full max-w-md rounded-3xl border border-line bg-panel p-6"
      >
        <p className="label text-neon">{totalMessages.toLocaleString("es")} mensajes leídos</p>
        <h2 id="identity-title" className="mt-2 font-display text-2xl font-bold text-bone">
          ¿Quién eres tú en este chat?
        </h2>
        <div className="mt-5 space-y-2.5">
          {main.map((p) => (
            <button
              key={p.name}
              type="button"
              onClick={() => onPick(p.name)}
              className="flex w-full items-center gap-3 rounded-2xl border border-line bg-panel-2 px-4 py-4 text-left transition-colors hover:border-neon"
            >
              <span className="grid size-10 place-items-center rounded-full bg-neon/10 text-neon">
                <UserRound className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-bone">{p.name}</span>
                <span className="text-sm text-ash">{p.count.toLocaleString("es")} mensajes</span>
              </span>
              <span className="label text-neon">Soy yo</span>
            </button>
          ))}
        </div>
        {extra > 0 && (
          <p className="mt-4 text-sm text-ash">
            Es un grupo: analizamos a las dos personas que más escriben y dejamos fuera a{" "}
            {extra === 1 ? "la otra" : `las otras ${extra}`}.
          </p>
        )}
        <button type="button" onClick={onCancel} className="mt-5 w-full py-2 text-sm text-ash underline-offset-4 hover:underline">
          Subir otro archivo
        </button>
      </motion.div>
    </div>
  );
}
