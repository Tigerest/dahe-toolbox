import { Info } from 'lucide-react';
import { useId, type ReactNode } from 'react';

/** Links a control to the label and the help text around it. */
interface ControlProps {
  id: string;
  'aria-describedby': string;
}

interface FieldProps {
  label: string;
  description: string;
  wide?: boolean;
  children: (control: ControlProps) => ReactNode;
}

export function Field({ label, description, wide, children }: FieldProps) {
  const id = useId();
  const helpId = `${id}-help`;
  return (
    <div className={`parameter-field ${wide ? 'is-wide' : ''}`}>
      <div className="field-heading">
        <label htmlFor={id}>{label}</label>
        <span className="help-dot" title={description}><Info size={13} /></span>
      </div>
      {children({ id, 'aria-describedby': helpId })}
      <small id={helpId}>{description}</small>
    </div>
  );
}
