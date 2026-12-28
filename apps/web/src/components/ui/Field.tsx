"use client";
import { useId, useRef, useState, type ComponentProps } from "react";
import { Search, X } from "lucide-react";
import "./controls.css";

type SearchProps = {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
};
export function SearchField({ label, placeholder = label, value, onChange, inputRef }: SearchProps) {
  const internal = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? internal;
  return (
    <div className="ds-search">
      <Search size={18} aria-hidden />
      <input
        type="search"
        ref={ref}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label="Borrar búsqueda"
          title="Borrar búsqueda"
          onClick={() => {
            onChange("");
            ref.current?.focus();
          }}
        >
          <X size={16} aria-hidden />
        </button>
      )}
    </div>
  );
}

type FieldProps = { label: string; hint?: string; error?: string } & ComponentProps<"input">;
export function Field({
  label,
  hint,
  error,
  id: provided,
  "aria-describedby": description,
  ...props
}: FieldProps) {
  const generated = useId();
  const id = provided ?? generated;
  const help = [description, hint && id + "-hint", error && id + "-error"].filter(Boolean).join(" ");
  return (
    <div className="ds-field">
      <label htmlFor={id}>{label}</label>
      <input
        {...props}
        id={id}
        aria-invalid={error ? true : props["aria-invalid"]}
        aria-describedby={help || undefined}
      />
      {hint && <small id={id + "-hint"}>{hint}</small>}
      {error && (
        <small id={id + "-error"} role="alert">
          {error}
        </small>
      )}
    </div>
  );
}

type AreaProps = Pick<ComponentProps<"textarea">, "name" | "required" | "rows" | "placeholder"> & {
  label: string;
  maxLength: number;
  defaultValue?: string;
};
export function TextAreaField({ label, maxLength, defaultValue = "", ...props }: AreaProps) {
  const id = useId();
  const [length, setLength] = useState(defaultValue.length);
  return (
    <div className="ds-field">
      <label htmlFor={id}>{label}</label>
      <textarea
        {...props}
        id={id}
        defaultValue={defaultValue}
        maxLength={maxLength}
        aria-describedby={id + "-count"}
        onChange={(e) => setLength(e.currentTarget.value.length)}
      />
      <small id={id + "-count"} className="ds-count">
        {length} / {maxLength} caracteres
      </small>
    </div>
  );
}
