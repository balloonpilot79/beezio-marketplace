import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { catalogRotationSlot, type DiscoveryVisit } from '../utils/catalogRotation';

const SEEN_KEY = 'beezio:discovery-seen';
const MAX_SEEN = 1000;
const MAX_VISITS = 12;
const PRODUCT_SELECTOR = '[data-discovery-product]';

type Visit = DiscoveryVisit & { category?: string; y: number; shelves: Map<string, number> };
const recentVisits = new Map<string, Visit>();

function readSeen(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string').slice(-MAX_SEEN) : [];
  } catch {
    return [];
  }
}

export function useCatalogVisit(ready: boolean) {
  const location = useLocation();
  const navType = useNavigationType();
  const entryKey = `${location.pathname}${location.search}:${location.key}`;
  const [entry] = useState(() => {
    const previous = navType === 'POP' && recentVisits.get(entryKey);
    const now = Date.now();
    const visit: Visit = previous || {
      now,
      hour: catalogRotationSlot(now),
      seed: Math.floor(Math.random() * 0x100000000),
      seen: new Set(readSeen()),
      y: 0,
      shelves: new Map(),
    };
    return { visit, restore: Boolean(previous) };
  });
  const { visit } = entry;
  const root = useRef<HTMLDivElement>(null);
  const shouldRestore = useRef(entry.restore);

  useEffect(() => {
    recentVisits.delete(entryKey);
    recentVisits.set(entryKey, visit);
    if (recentVisits.size > MAX_VISITS) {
      const oldest = recentVisits.keys().next();
      if (!oldest.done) recentVisits.delete(oldest.value);
    }
  }, [entryKey, visit]);

  useEffect(() => {
    const page = root.current;
    if (!page || !ready) return;
    if (shouldRestore.current) {
      window.scrollTo(0, visit.y);
      page.querySelectorAll<HTMLElement>('[data-discovery-shelf]').forEach((shelf) => {
        shelf.scrollLeft = visit.shelves.get(shelf.dataset.discoveryShelf || '') || 0;
      });
      shouldRestore.current = false;
    }
    const rememberScroll = () => { visit.y = window.scrollY; };
    const rememberShelf = (event: Event) => {
      const shelf = event.target as HTMLElement;
      const name = shelf.dataset?.discoveryShelf;
      if (name) visit.shelves.set(name, shelf.scrollLeft);
    };
    window.addEventListener('scroll', rememberScroll, { passive: true });
    page.addEventListener('scroll', rememberShelf, { capture: true, passive: true });
    return () => {
      window.removeEventListener('scroll', rememberScroll);
      page.removeEventListener('scroll', rememberShelf, true);
    };
  }, [ready, visit]);

  useEffect(() => {
    const page = root.current;
    if (!page || typeof IntersectionObserver === 'undefined' || typeof MutationObserver === 'undefined') return;
    const recorded = new Set<string>();
    const observer = new IntersectionObserver((entries) => {
      const viewed = new Set<string>();
      for (const impression of entries) {
        if (!impression.isIntersecting || impression.intersectionRatio < 0.5 || !page.contains(impression.target)) continue;
        const id = (impression.target as HTMLElement).dataset.discoveryProduct;
        if (!id || recorded.has(id)) continue;
        recorded.add(id);
        viewed.add(id);
      }
      if (!viewed.size) return;
      try {
        const history = readSeen().filter((id) => !viewed.has(id));
        localStorage.setItem(SEEN_KEY, JSON.stringify([...history, ...viewed].slice(-MAX_SEEN)));
      } catch {
        // Visitors can still browse when browser storage is unavailable.
      }
    }, { threshold: 0.5 });
    const forCards = (node: Node, fn: (card: Element) => void) => {
      if (!(node instanceof Element)) return;
      if (node.matches(PRODUCT_SELECTOR)) fn(node);
      node.querySelectorAll(PRODUCT_SELECTOR).forEach(fn);
    };
    forCards(page, (card) => observer.observe(card));
    const mutations = new MutationObserver((changes) => {
      for (const change of changes) {
        change.removedNodes.forEach((node) => forCards(node, (card) => observer.unobserve(card)));
        change.addedNodes.forEach((node) => forCards(node, (card) => observer.observe(card)));
      }
    });
    mutations.observe(page, { childList: true, subtree: true });
    return () => { mutations.disconnect(); observer.disconnect(); };
  }, []);

  return {
    visit, root, restored: entry.restore,
    backState: { from: `${location.pathname}${location.search}${location.hash}`, fromDiscovery: true },
  };
}
