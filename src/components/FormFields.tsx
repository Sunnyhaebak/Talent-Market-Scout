import React from "react";
import { CURRENCY_OPTIONS } from "../lib/format";
import type { SupportedCurrency } from "../types";

export const FIELD_INPUT_CLASS =
  "w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#372992] focus:border-[#372992]";

interface CurrencySelectProps {
  id: string;
  value: SupportedCurrency;
  onChange: (currency: SupportedCurrency) => void;
  compact?: boolean;
  showSymbols?: boolean;
}

export const CurrencySelect: React.FC<CurrencySelectProps> = ({
  id,
  value,
  onChange,
  compact = false,
  showSymbols = true,
}) => (
  <select
    id={id}
    value={value}
    onChange={(e) => onChange(e.target.value as SupportedCurrency)}
    className={
      compact
        ? "px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#372992]"
        : FIELD_INPUT_CLASS
    }
  >
    {CURRENCY_OPTIONS.map((c) => (
      <option key={c.value} value={c.value}>
        {showSymbols ? c.label : c.value}
      </option>
    ))}
  </select>
);
