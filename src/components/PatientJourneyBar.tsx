"use client";

import { CheckCircle } from "lucide-react";

const JOURNEY_STEPS = [
  { key: "LEAD", label: "Lead" },
  { key: "AVALIADO", label: "Avaliado" },
  { key: "PROPOSTA_ENVIADA", label: "Proposta" },
  { key: "ACEITO", label: "Aceito" },
  { key: "CONTRATADO", label: "Contratado" },
  { key: "ALOCACAO_PENDENTE", label: "Alocação" },
  { key: "ATIVO", label: "Ativo" },
];

interface PatientJourneyBarProps {
  currentStatus: string;
  compact?: boolean;
}

export default function PatientJourneyBar({ currentStatus, compact }: PatientJourneyBarProps) {
  const currentIndex = JOURNEY_STEPS.findIndex((s) => s.key === currentStatus);

  return (
    <div className={`flex items-center ${compact ? "gap-1" : "gap-0"}`}>
      {JOURNEY_STEPS.map((step, i) => {
        const isPast = i < currentIndex;
        const isCurrent = i === currentIndex;
        const isFuture = i > currentIndex;

        return (
          <div key={step.key} className="flex items-center">
            {i > 0 && (
              <div
                className={`${compact ? "w-3" : "w-6"} h-0.5 ${isPast ? "bg-teal-400" : "bg-slate-200"}`}
              />
            )}
            <div className="flex flex-col items-center">
              <div
                className={`flex items-center justify-center rounded-full transition-colors ${
                  compact ? "h-5 w-5" : "h-7 w-7"
                } ${
                  isPast
                    ? "bg-teal-500 text-white"
                    : isCurrent
                    ? "bg-teal-600 text-white ring-2 ring-teal-200"
                    : "bg-slate-100 text-slate-400"
                }`}
              >
                {isPast ? (
                  <CheckCircle className={compact ? "h-3 w-3" : "h-4 w-4"} />
                ) : (
                  <span className={`font-bold ${compact ? "text-[9px]" : "text-[10px]"}`}>{i + 1}</span>
                )}
              </div>
              {!compact && (
                <span
                  className={`mt-1 text-[10px] font-medium leading-tight ${
                    isCurrent ? "text-teal-700" : isPast ? "text-teal-600" : "text-slate-400"
                  }`}
                >
                  {step.label}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
