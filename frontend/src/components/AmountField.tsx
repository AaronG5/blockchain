import { useId } from "react";

interface AmountFieldProps {
   label: string;
   value: string;
   onChange(value: string): void;
   hint?: string;
   error?: string | null;
   presets?: { label: string; value: string }[];
}

/** ETH amount input with optional quick-pick buttons. */
export function AmountField({ label, value, onChange, hint, error, presets }: AmountFieldProps) {
   const id = useId();
   return (
      <div className="field">
         <label htmlFor={id}>{label}</label>
         <div className={`amount-input${error ? " has-error" : ""}`}>
            <input
               id={id}
               type="text"
               inputMode="decimal"
               autoComplete="off"
               placeholder="0.0"
               value={value}
               onChange={(event) => onChange(event.target.value)}
               aria-invalid={!!error}
               aria-describedby={`${id}-hint`}
            />
            <span className="unit">ETH</span>
         </div>
         {presets && presets.length > 0 && (
            <div className="presets">
               {presets.map((preset) => (
                  <button key={preset.label} type="button" className="btn btn--chip" onClick={() => onChange(preset.value)}>
                     {preset.label}
                  </button>
               ))}
            </div>
         )}
         <p id={`${id}-hint`} className={error ? "field-error" : "field-hint"}>
            {error ?? hint}
         </p>
      </div>
   );
}
