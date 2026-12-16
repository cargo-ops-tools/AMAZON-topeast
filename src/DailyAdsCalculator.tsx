import { useEffect, useRef, useState } from "react";

// Load on first use and keep the working draft and saved rows when switching tools.
export default function DailyAdsCalculator({ active }: { active: boolean }) {
  const [opened, setOpened] = useState(active);
  const [height, setHeight] = useState(900);
  const observer = useRef<ResizeObserver | null>(null);

  useEffect(() => {
    if (active) setOpened(true);
  }, [active]);

  useEffect(() => () => observer.current?.disconnect(), []);

  return (
    <div className="module-screen" hidden={!active}>
      {opened && (
        <iframe
          title="日销广告测算"
          src="./daily-ads.html"
          style={{ display: "block", width: "100%", height, border: 0 }}
          onLoad={({ currentTarget }) => {
            observer.current?.disconnect();
            const body = currentTarget.contentDocument?.body;
            if (!body) return;
            const resize = () => {
              const next = Math.ceil(body.getBoundingClientRect().height);
              if (next > 0) setHeight(next);
            };
            resize();
            observer.current = new ResizeObserver(resize);
            observer.current.observe(body);
          }}
        />
      )}
    </div>
  );
}
