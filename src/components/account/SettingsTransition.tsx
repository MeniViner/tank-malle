import { useCallback, useLayoutEffect, useRef, type ReactNode } from 'react';

/** The departing page is a visual snapshot only: no portals, effects, focus or handlers survive routing. */
export function SettingsTransition({ screen, hub, children }: {screen: string; hub: boolean; children: ReactNode}) {
  const layer = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLDivElement | null>(null);
  const outgoing = useRef<HTMLElement | null>(null);
  const previous = useRef<{ screen: string; hub: boolean } | null>(null);
  const sceneRef = useCallback((node: HTMLDivElement | null) => {
    if (!node && current.current) {
      const copy = current.current.cloneNode(true) as HTMLElement;
      copy.removeAttribute('data-testid');
      copy.querySelectorAll('[id],[data-testid]').forEach(el => { el.removeAttribute('id'); el.removeAttribute('data-testid'); });
      outgoing.current = copy;
    }
    current.current = node;
  }, []);
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { screen, hub };
    const copied = outgoing.current;
    outgoing.current = null;
    const next = current.current, stage = layer.current;
    if (!from || from.screen === screen || !next || !stage) return;
    const target = hub && !from.hub ? [...next.querySelectorAll<HTMLElement>("[data-setting-key]")].find(node => node.dataset.settingKey === from.screen) : null;
    (target ?? next.querySelector<HTMLElement>('h1'))?.focus({ preventScroll: true });
    if (!copied || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const motion = hub ? 'back' : 'forward';
    copied.className = `settings-scene settings-leaving settings-leaving-${motion}`;
    copied.inert = true;
    stage.inert = true;
    stage.replaceChildren(copied);
    next.classList.add('settings-entering', `settings-entering-${motion}`);
    const stop = () => {
      next.classList.remove('settings-entering', `settings-entering-${motion}`);
      stage.replaceChildren();
    };
    const timer = window.setTimeout(stop, 320);
    return () => { window.clearTimeout(timer); stop(); };
  }, [screen, hub]);
  return <div className="settings-transition"><div ref={layer} className="settings-motion-layer" aria-hidden="true" />
    <div key={screen} ref={sceneRef} className="settings-scene" data-testid="settings-scene">{children}</div>
  </div>;
}
