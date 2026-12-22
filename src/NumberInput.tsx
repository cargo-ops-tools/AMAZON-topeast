import { useEffect, useRef, useState, type FocusEvent, type InputHTMLAttributes } from "react";
import { numberInputValue } from "./lib/input";

interface NumberInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange"> {
  value: number | null | undefined;
  onRawChange: (value: string) => void;
  showZero?: boolean;
}

function draftValue(value: number | null | undefined, showZero: boolean): string {
  if (showZero && value === 0) return "0";
  const displayValue = numberInputValue(value);
  return displayValue === "" ? "" : String(displayValue);
}

function NumberInput({ value, onRawChange, onFocus, onBlur, showZero = false, ...props }: NumberInputProps) {
  const [draft, setDraft] = useState(() => draftValue(value, showZero));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setDraft(draftValue(value, showZero));
  }, [value, showZero]);

  const handleFocus = (event: FocusEvent<HTMLInputElement>) => {
    focused.current = true;
    onFocus?.(event);
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    focused.current = false;
    setDraft(draftValue(value, showZero));
    onBlur?.(event);
  };

  return (
    <input
      {...props}
      type="number"
      value={draft}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={(event) => {
        setDraft(event.target.value);
        onRawChange(event.target.value);
      }}
    />
  );
}

export default NumberInput;
