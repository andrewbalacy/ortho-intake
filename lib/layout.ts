// Layout choices kept in this browser: which side panels are open and how wide the details
// are. No patient, search or record is ever part of them.
export const LAYOUT_KEY = "orthointake-layout";

export const DETAILS_WIDTH = { min: 320, standard: 380, expanded: 640, max: 760 };

interface Saved {
  nav?: "expanded" | "collapsed"; // on wide screens
  navCompact?: "expanded" | "collapsed"; // on tablets, where the rail is the default
  directory?: "open" | "closed";
  detailsWidth?: number;
}

export interface Layout {
  nav: "expanded" | "collapsed";
  directory: "open" | "closed";
  detailsWidth: number;
}

// The current layout lives on <html>, like the color mode, and styles read it there. The
// script sets it before the first paint, so the page never jumps from one layout to another.
export const LAYOUT_SCRIPT = `(function(){var s={};try{s=JSON.parse(localStorage.getItem("${LAYOUT_KEY}"))||{}}catch(e){}var r=document.documentElement;r.dataset.nav=innerWidth>=1180?s.nav||"expanded":s.navCompact||"collapsed";r.dataset.directory=s.directory||(innerWidth>=1680?"open":"closed");r.style.setProperty("--details-width",(+s.detailsWidth||${DETAILS_WIDTH.standard})+"px")})()`;

const listeners = new Set<() => void>();
let blocked: Saved = {}; // stands in for storage when the browser blocks it

function read(): Saved {
  try {
    return JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "{}") ?? {};
  } catch {
    return blocked;
  }
}

export const isWide = (): boolean => window.innerWidth >= 1180;

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const wide = window.matchMedia("(width >= 1180px)");
  // Tablets and wide screens each keep their own navigation choice.
  const onCross = () => {
    const saved = read();
    const root = document.documentElement;
    root.dataset.nav = isWide() ? (saved.nav ?? "expanded") : (saved.navCompact ?? "collapsed");
    listener();
  };
  wide.addEventListener("change", onCross);
  return () => {
    listeners.delete(listener);
    wide.removeEventListener("change", onCross);
  };
}

export function setLayout(change: Partial<Layout>, save = true): void {
  const root = document.documentElement;
  if (change.nav) root.dataset.nav = change.nav;
  if (change.directory) root.dataset.directory = change.directory;
  if (change.detailsWidth) root.style.setProperty("--details-width", `${change.detailsWidth}px`);
  listeners.forEach((listener) => listener());
  if (!save) return;

  const { nav, ...rest } = change;
  const saved: Saved = { ...read(), ...rest };
  if (nav) saved[isWide() ? "nav" : "navCompact"] = nav;
  blocked = saved;
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(saved));
  } catch {
    // The choice then lasts until the page is reloaded.
  }
}

export const getNav = () => (document.documentElement.dataset.nav ?? "expanded") as Layout["nav"];
export const getDirectory = () =>
  (document.documentElement.dataset.directory ?? "closed") as Layout["directory"];
export const getDetailsWidth = () =>
  parseInt(document.documentElement.style.getPropertyValue("--details-width")) ||
  DETAILS_WIDTH.standard;
