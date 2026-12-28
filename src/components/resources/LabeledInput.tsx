interface LabeledInputProps {
  label: string;
  className?: string;
  title?: string;
  value: string;
  maxLength?: number;
  placeholder?: string;
  onFocus?: () => void;
  onChange: (value: string) => void;
}

export function LabeledInput({ label, className, title, value, maxLength, placeholder, onFocus, onChange }: LabeledInputProps) {
  return (
    <label className={className} title={title}>
      <small>{label}</small>
      <input
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onFocus={onFocus}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
