import { useId, useLayoutEffect, useRef, useState } from "react";
import type { SpotlightItem } from "../../lib/home/spotlight";
import { NumericText } from "../Fmt";
import { DesignIcon } from "../icons";
import { SpotlightCard } from "../SpotlightCard";

export function HomeSpotlight({ items, onOpen, onDismiss, onEmpty }: {
  items: SpotlightItem[]; onOpen: (item: SpotlightItem) => void; onDismiss: (id: string) => void; onEmpty: () => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const trackId = useId();
  const restoreFocus = useRef(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const ids = items.map(item => item.id).join("|");
  const count = items.length;
  const active = Math.max(0, items.findIndex(item => item.id === selectedId));

  useLayoutEffect(() => {
    const element = track.current;
    if (element) element.scrollTo({ left: -active * (element.clientWidth + 12), behavior: "instant" });
    if (selectedId && !items.some(item => item.id === selectedId)) setSelectedId(null);
    if (restoreFocus.current) {
      restoreFocus.current = false;
      if (!count) onEmpty();
      else element?.querySelectorAll<HTMLButtonElement>(".tm-spotlight-open")[active]?.focus({ preventScroll: true });
    }
    // Item identity changes realign the selected card; ordinary scrolling does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  if (!count) return null;
  return <section className="home-spotlight" aria-label="מה חשוב עכשיו" aria-roledescription="קרוסלה"
    data-testid="home-spotlight">
    <div ref={track} id={trackId} className="home-spotlight-track" data-testid="spotlight-track" onScroll={() => {
      const element = track.current;
      if (element && element.clientWidth) {
        const position = Math.min(count - 1, Math.round(Math.abs(element.scrollLeft) / (element.clientWidth + 12)));
        setSelectedId(items[position].id);
      }
    }}>
      {items.map((item, position) => <div key={item.id} className="home-spotlight-slide" role="group"
        aria-roledescription="שקופית" aria-label={`${position + 1} מתוך ${count}`}>
        <SpotlightCard {...item} itemType={item.id === "writes-attention" ? "write" : item.id.split(":")[0]}
          icon={<DesignIcon name={item.icon} />} title={<NumericText>{item.title}</NumericText>}
          body={<NumericText>{item.body}</NumericText>} onOpen={() => onOpen(item)}
          dismissLabel={`הסתרת הכרטיס: ${item.title}`} onDismiss={item.sticky ? undefined : () => {
            restoreFocus.current = true; onDismiss(item.id);
          }} />
      </div>)}
    </div>
    {count > 1 ? <div className="home-spotlight-dots" data-testid="spotlight-dots" role="group" aria-label="בחירת התראה">
      {items.map((item, position) => <button key={item.id} type="button" aria-controls={trackId}
        aria-label={`התראה ${position + 1} מתוך ${count}: ${item.title}`}
        aria-current={position === active ? "true" : undefined} onClick={() => {
          const element = track.current;
          if (element) element.scrollTo({ left: -position * (element.clientWidth + 12), behavior: "instant" });
          setSelectedId(item.id);
        }} />)}
    </div> : null}
  </section>;
}
