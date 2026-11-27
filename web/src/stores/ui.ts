import { defineStore } from "pinia";
import { nextTick } from "vue";

type Theme = "dark" | "light";
interface Toast { id: number; text: string; kind: "success" | "error" }
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage disabled */ } };

export const useUi = defineStore("ui", {
  state: () => ({
    theme: (read("myhire.theme") === "light" ? "light" : "dark") as Theme,
    collapsed: read("myhire.sidebar") === "collapsed",
    toasts: [] as Toast[],
    quickLog: false,
  }),
  actions: {
    /** Circular reveal from the pointer, via the View Transitions API (same as the CRM). */
    async setTheme(next: Theme, evt?: MouseEvent) {
      write("myhire.theme", next);
      const apply = async () => { this.theme = next; document.documentElement.dataset.theme = next; await nextTick(); };
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const doc = document as Document & { startViewTransition?: (cb: () => Promise<void>) => { ready: Promise<void> } };
      if (!doc.startViewTransition || reduce) return apply();
      const x = evt?.clientX ?? 40, y = evt?.clientY ?? window.innerHeight - 40;
      const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      const vt = doc.startViewTransition(apply);
      await vt.ready.catch(() => undefined);
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 700, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
      );
    },
    toggleTheme(evt?: MouseEvent) { return this.setTheme(this.theme === "dark" ? "light" : "dark", evt); },
    toggleSidebar() { this.collapsed = !this.collapsed; write("myhire.sidebar", this.collapsed ? "collapsed" : "expanded"); },
    toast(text: string, kind: Toast["kind"] = "success") {
      const id = Date.now() + Math.random();
      this.toasts.push({ id, text, kind });
      setTimeout(() => { this.toasts = this.toasts.filter((t) => t.id !== id); }, 4200);
    },
  },
});
