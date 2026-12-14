import { useEffect, useRef, useState } from "react";

// Load on first use and keep the working draft and saved rows when switching tools.
export default function ReturnLossCalculator({ active }: { active: boolean }) {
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
          title="退货损失测算"
          src={new URL("./return-loss.html", import.meta.url).href}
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
