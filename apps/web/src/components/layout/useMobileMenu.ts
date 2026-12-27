import { useEffect, useRef, useState } from "react";
export function useMobileMenu() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const menu = useRef<HTMLElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!mobileOpen) return;
    const panel = menu.current,
      button = trigger.current;
    const media = window.matchMedia("(max-width:760px)");
    const close = () => setMobileOpen(false);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() =>
      panel?.querySelector<HTMLElement>(".sidebar-mobile-close")?.focus({ preventScroll: true }),
    );
    function handle(e: KeyboardEvent) {
      if (e.key === "Escape") close();
      if (e.key !== "Tab" || !panel) return;
      const links = Array.from(panel.querySelectorAll<HTMLElement>("button,a[href]")).filter(
        (el) => el.offsetWidth,
      );
      const first = links[0],
        last = links[links.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      }
      if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
    media.addEventListener("change", close);
    document.addEventListener("keydown", handle);
    return () => {
      cancelAnimationFrame(frame);
      media.removeEventListener("change", close);
      document.removeEventListener("keydown", handle);
      document.body.style.overflow = previous;
      button?.focus();
    };
  }, [mobileOpen]);
  return { mobileOpen, setMobileOpen, menu, trigger };
}
