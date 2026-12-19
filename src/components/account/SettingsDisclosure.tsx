import { useId, useState, type ReactNode } from 'react';
import { InfoIcon } from '../icons';

export function SettingsDisclosure({ label, content, children }: {label: string; content: ReactNode; children: (trigger: ReactNode) => ReactNode}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return <div className="settings-disclosure">
    {children(<button type="button" className="settings-info" aria-label={label} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}><InfoIcon size={17}/></button>)}
    <div id={id} hidden={!open} className="settings-info-copy">{open ? content : null}</div>
  </div>;
}
