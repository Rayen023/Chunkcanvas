import {
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";

/** The pointer must move this far before a press becomes a drag. */
const THRESHOLD = 4;

interface Drag<T> {
  item: T;
  /** The order that would apply if the item were dropped now. */
  order: T[];
  /** Where the floating copy is on the screen. */
  box: { left: number; top: number; width: number; height: number };
}

/**
 * Reorders the children of a list by dragging. Children need a `data-id`. While one is
 * dragged, the list shows the order it would get, and the others slide to their new places.
 */
export function useReorder<T extends string>(
  listRef: RefObject<HTMLElement | null>,
  items: T[],
  onChange: (items: T[]) => void,
) {
  const [drag, setDrag] = useState<Drag<T> | null>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);

  const children = () => [...(listRef.current?.children ?? [])] as HTMLElement[];

  /** Call this right before a change, so that everything slides from where it is now. */
  const remember = () => {
    before.current = new Map(
      children().map((child) => [child.dataset.id ?? "", child.getBoundingClientRect()]),
    );
  };

  useLayoutEffect(() => {
    const places = before.current;
    before.current = null;
    if (!places || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const child of [...(listRef.current?.children ?? [])] as HTMLElement[]) {
      const from = places.get(child.dataset.id ?? "");
      if (!from) continue;
      for (const animation of child.getAnimations()) animation.cancel();
      const to = child.getBoundingClientRect();
      const x = from.left - to.left;
      const y = from.top - to.top;
      if (!x && !y) continue;
      child.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], {
        duration: 220,
        easing: "cubic-bezier(0.2, 0, 0, 1)",
      });
    }
  });

  const start = (item: T, event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as Element).closest("button")) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    const { clientX, clientY, pointerId } = event;
    let order = items;
    let current = box;
    let isDragging = false;

    const onMove = (move: globalThis.PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      const x = move.clientX - clientX;
      const y = move.clientY - clientY;
      if (!isDragging && Math.hypot(x, y) < THRESHOLD) return;
      isDragging = true;
      current = new DOMRect(box.left + x, box.top + y, box.width, box.height);

      const others = order.filter((other) => other !== item);
      const list = listRef.current?.getBoundingClientRect();
      const elements = new Map(children().map((child) => [child.dataset.id, child]));
      // Offsets ignore the running animations, so the target does not flicker.
      const isPassed = (other: T) => {
        const element = elements.get(other);
        if (!element || !list) return false;
        const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = element;
        const pointerX = move.clientX - list.left;
        const pointerY = move.clientY - list.top;
        const gap = 4;
        if (pointerY > offsetTop + offsetHeight + gap) return true;
        if (pointerY < offsetTop - gap) return false;
        return pointerX > offsetLeft + offsetWidth / 2;
      };
      const index = others.findLastIndex(isPassed) + 1;
      const next = others.toSpliced(index, 0, item);
      if (next.some((other, i) => other !== order[i])) {
        remember();
        order = next;
      }
      // A DOMRect cannot be used as a style, because its values are not its own properties.
      const { left, top, width, height } = current;
      setDrag({ item, order, box: { left, top, width, height } });
    };

    const stop = (isDropped: boolean) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      if (!isDragging) return;
      remember();
      // The item slides into its place from where it was let go.
      before.current?.set(item, current);
      setDrag(null);
      if (isDropped && order.some((other, i) => other !== items[i])) onChange(order);
    };
    const onUp = (up: globalThis.PointerEvent) => {
      if (up.pointerId === pointerId) stop(true);
    };
    const onCancel = () => stop(false);
    const onKey = (key: KeyboardEvent) => {
      if (key.key === "Escape") stop(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
  };

  return { drag, order: drag?.order ?? items, start, remember };
}
