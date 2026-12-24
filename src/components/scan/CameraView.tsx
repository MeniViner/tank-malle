import { useId, type CSSProperties, type ReactNode } from 'react';
import { CloseIcon } from '../icons';
import { boundedZoom, digitalCrop, type CameraZoomState } from './cameraZoom';
import './LiveCamera.css';

export type CameraStatus = 'opening' | 'ready' | 'paused' | 'error' | 'invalid' | 'stalled' | 'limit';
const captions = { opening: 'פותחים מצלמה…', ready: 'מנתחים את ספרות הצג…', paused: 'המצלמה נעצרה ברקע.', error: 'המצלמה לא זמינה.', invalid:'התמונה חשוכה. בדקו את העדשה ונסו שוב.', stalled:'אין תמונה חדשה. בחרו תמונה או מלאו ידנית.', limit:'הסריקה נעצרה. נסו שוב או מלאו ידנית.' };
const factor = (value: number) => Number(value.toFixed(2)).toString();

export function CameraView({ aspect, zoom, state, hint, onClose, onZoom, children }: {
  hint?:string; aspect: number; zoom: CameraZoomState | null; state: CameraStatus;
  onClose: () => void; onZoom: (value: number) => void; children: ReactNode;
}) {
  const id = useId();
  const presets = zoom ? [1, 2, 10].filter(value =>
    value >= zoom.min && value <= zoom.max && boundedZoom(value, zoom) === value) : [];
  return <div className="scan-camera" data-state={state}>
    <div className="scan-camera-preview" style={{aspectRatio: aspect, maxWidth: `calc(var(--scan-preview-height) * ${aspect})`}}>
      <div className="scan-camera-frame" style={{transform: `scale(${digitalCrop(zoom)})`}}>{children}</div>
      {state === 'ready' && <div className="scan-camera-target" aria-hidden="true"><i/><i/><i/><i/></div>}
    </div>
    <div className="scan-camera-caption"><span className={state === 'ready' ? 'scan-live-dot' : ''} aria-hidden="true"/><p role="status">{state==='ready' && hint ? hint : captions[state]}</p></div>
    <button type="button" className="scan-camera-close" aria-label="סגירת מצלמה" onClick={onClose}><CloseIcon size={16}/></button>
    {state === 'ready' && zoom && <div className="scan-camera-zoom" dir="ltr">
      {presets.map(value => <button key={value} type="button" className="scan-zoom-preset"
        aria-label={`הגדלה פי ${value}`} aria-pressed={zoom.value === value} onClick={() => onZoom(value)}>
        <span>{factor(value)}×</span>
      </button>)}
      <input id={id} type="range" dir="ltr" min={zoom.min} max={zoom.max} step={zoom.step} value={zoom.value}
        style={{'--zoom-fill': `${100 * (zoom.value - zoom.min) / (zoom.max - zoom.min)}%`} as CSSProperties}
        aria-label={digitalCrop(zoom) > 1 || zoom.mode === 'digital' ? 'זום דיגיטלי' : 'זום'} aria-valuetext={`פי ${factor(zoom.value)}`}
        onChange={event => onZoom(event.currentTarget.valueAsNumber)}/>
      <output htmlFor={id} aria-live="off">{factor(zoom.value)}×</output>
    </div>}
  </div>;
}
