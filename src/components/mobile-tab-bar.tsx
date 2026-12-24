"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Cable, FolderKanban, LayoutGrid, MessageCircle } from "lucide-react";

// SAMURA daily job: chat by thumb, then jump to workspace, studio tools or
// connectors. One primary pattern (floating pill, labelled, max 5) plus the
// existing slide-over sidebar for history, account and sign out.
// The bar never covers the composer: space is reserved in globals.css and
// the bar hides while an editable field (keyboard) is focused.
const tabs = [
  { href: "/chat", label: "Chat", icon: MessageCircle, match: (p: string) => p.startsWith("/chat") },
  { href: "/studio/workspace", label: "Workspace", icon: FolderKanban, match: (p: string) => p.startsWith("/studio/workspace") },
  { href: "/studio", label: "Studio", icon: LayoutGrid, match: (p: string) => p === "/studio" || (p.startsWith("/studio/") && !p.startsWith("/studio/workspace") && !p.startsWith("/studio/connect")) },
  { href: "/studio/connect", label: "Connect", icon: Cable, match: (p: string) => p.startsWith("/studio/connect") },
] as const;

export default function MobileTabBar() {
  const pathname = usePathname() ?? "";
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const isEditable = (el: EventTarget | null) =>
      el instanceof HTMLElement && (el.tagName === "TEXTAREA" || el.tagName === "INPUT" || el.isContentEditable);
    const onFocusIn = (e: FocusEvent) => { if (isEditable(e.target)) setKeyboardOpen(true); };
    const onFocusOut = (e: FocusEvent) => { if (!isEditable(e.relatedTarget)) setKeyboardOpen(false); };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => { document.removeEventListener("focusin", onFocusIn); document.removeEventListener("focusout", onFocusOut); };
  }, []);
  if (!pathname.startsWith("/studio")) return null; // Chat keeps current main tab bar, no duplicate.
  return (
    <nav aria-label="SAMURA main" data-hidden={keyboardOpen || undefined} className="samura-tabbar">
      {tabs.map(({ href, label, icon: Icon, match }) => {
        const active = match(pathname);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className="samura-tab" data-active={active || undefined}>
            <Icon size={20} aria-hidden="true" strokeWidth={active ? 2.4 : 1.8} />
            <span>{label}</span>
            <span aria-hidden="true" className="samura-tab-dot" />
          </Link>
        );
      })}
    </nav>
  );
}
